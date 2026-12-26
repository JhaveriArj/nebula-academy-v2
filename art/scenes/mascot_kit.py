"""Helpers for the mascot: mesh building, materials, light and render set-up.

Everything is made from numbers here; nothing is imported. Metres, Z up, the mascot faces -Y.
"""
import math
import os
import subprocess
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
DRAFT = "--draft" in ARGS


def path(*parts):
    return os.path.join(ROOT, *parts)


def srgb(hex_):
    out = []
    for i in (1, 3, 5):
        c = int(hex_[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


# name: colour, metallic, roughness, clear coat, alpha
MATERIALS = {
    "helmet": ("#4656F2", 0.0, 0.36, 0.6, 1),
    "groove": ("#0C0F3A", 0.0, 0.6, 0, 1),
    "face": ("#B09ADB", 0.0, 0.42, 0, 1),
    "glass": ("#DCD0F7", 0.0, 0.04, 0, 0.05),
    "eye": ("#7A4CC6", 0.0, 0.16, 0, 1),
    "eyeline": ("#0A0C30", 0.0, 0.4, 0, 1),
    "iris": ("#C79BFF", 0.0, 0.25, 0, 1),
    "glint": ("#F3EDFF", 0.0, 0.3, 0, 1),
    "yellow": ("#FFC91E", 0.0, 0.32, 0.6, 1),
    "amber": ("#A56A00", 0.0, 0.45, 0, 1),
    "navy": ("#171B5C", 0.0, 0.36, 0.5, 1),
    "fin": ("#1E2368", 0.0, 0.55, 0, 1),
    "violet": ("#6B48A2", 0.0, 0.44, 0, 1),
    "joint": ("#33255F", 0.0, 0.5, 0, 1),
    "pink": ("#F590C6", 0.0, 0.5, 0, 1),
    "thread": ("#A98AE0", 0.0, 0.7, 0, 1),
    "magenta": ("#C4246E", 0.0, 0.42, 0, 1),
}


def make_materials():
    out = {}
    for name, (colour, metal, rough, coat, alpha) in MATERIALS.items():
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        p.inputs["Base Color"].default_value = srgb(colour)
        p.inputs["Metallic"].default_value = metal
        p.inputs["Roughness"].default_value = rough
        if coat:
            p.inputs["Coat Weight"].default_value = coat
            p.inputs["Coat Roughness"].default_value = 0.08
        if alpha < 1:
            p.inputs["Alpha"].default_value = alpha
            m.surface_render_method = "BLENDED"
        m.use_backface_culling = True
        m.diffuse_color = srgb(colour)
        out[name] = m
    return out


def visor(obj):
    """For the stills only: clear glass that keeps its reflections, and a woven grain on the suit."""
    for m in obj.data.materials:
        t = m.node_tree
        out = next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL")
        if m.name.startswith("glass"):
            mix, clear, shine, fresnel = (t.nodes.new(k) for k in ("ShaderNodeMixShader", "ShaderNodeBsdfTransparent", "ShaderNodeBsdfGlossy", "ShaderNodeFresnel"))
            shine.inputs["Roughness"].default_value = 0.03
            fresnel.inputs["IOR"].default_value = 1.6
            # Only what the camera sees directly reflects: light on its way to the face passes through.
            ray, both = t.nodes.new("ShaderNodeLightPath"), t.nodes.new("ShaderNodeMath")
            both.operation = "MULTIPLY"
            t.links.new(fresnel.outputs[0], both.inputs[0])
            t.links.new(ray.outputs["Is Camera Ray"], both.inputs[1])
            t.links.new(both.outputs[0], mix.inputs[0])
            t.links.new(clear.outputs[0], mix.inputs[1])
            t.links.new(shine.outputs[0], mix.inputs[2])
            t.links.new(mix.outputs[0], out.inputs["Surface"])
        elif m.name.split(".")[0] in ("violet", "navy", "joint"):
            p = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
            at, bump = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeBump")
            bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.35, 0.0012
            waves = []
            for axis in ("X", "Z"):
                w = t.nodes.new("ShaderNodeTexWave")
                w.bands_direction = axis
                w.inputs["Scale"].default_value = 95
                w.inputs["Distortion"].default_value = 0.6
                t.links.new(at.outputs["Object"], w.inputs["Vector"])
                waves.append(w)
            add = t.nodes.new("ShaderNodeMath")
            t.links.new(waves[0].outputs["Factor"] if "Factor" in waves[0].outputs else waves[0].outputs[1], add.inputs[0])
            t.links.new(waves[1].outputs["Factor"] if "Factor" in waves[1].outputs else waves[1].outputs[1], add.inputs[1])
            t.links.new(add.outputs[0], bump.inputs["Height"])
            t.links.new(bump.outputs[0], p.inputs["Normal"])


class Builder:
    """Collects parts into one mesh. A part belongs to one bone, so joints stay rigid. Only the
    fingers bend: there each point can share itself out, as {bone: how much}."""

    def __init__(self):
        self.verts, self.faces, self.mats, self.bones = [], [], [], []

    def add(self, verts, faces, mat, bone):
        """mat is a material name, or one name for each face."""
        base = len(self.verts)
        self.verts += [Vector(v) for v in verts]
        self.bones += bone if isinstance(bone, list) else [bone] * len(verts)
        for i, f in enumerate(faces):
            self.faces.append([base + k for k in f])
            self.mats.append(mat if isinstance(mat, str) else mat[i])

    def add_bm(self, bm, mat, bone):
        bm.verts.index_update()
        self.add([v.co.copy() for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], mat, bone)
        bm.free()

    # ---- shapes
    def lathe(self, profile, segs, mat, bone, matrix=Matrix(), sx=1.0, sy=1.0):
        """profile is (radius, height) from bottom to top. A radius of 0 closes the end."""
        verts, rings, faces = [], [], []
        for r, z in profile:
            if r < 1e-6:
                rings.append([len(verts)])
                verts.append(matrix @ Vector((0, 0, z)))
            else:
                rings.append(list(range(len(verts), len(verts) + segs)))
                for i in range(segs):
                    a = 2 * math.pi * i / segs
                    verts.append(matrix @ Vector((r * math.cos(a) * sx, r * math.sin(a) * sy, z)))
        for a, b in zip(rings, rings[1:]):
            for i in range(segs):
                j = (i + 1) % segs
                if len(a) == 1:
                    faces.append([a[0], b[j], b[i]])
                elif len(b) == 1:
                    faces.append([a[i], a[j], b[0]])
                else:
                    faces.append([a[i], a[j], b[j], b[i]])
        self.add(verts, faces, mat, bone)

    def ellipsoid(self, centre, radii, mat, bone, segs=20, rings=12, rot=Matrix()):
        m = Matrix.Translation(centre) @ rot.to_4x4() @ Matrix.Diagonal((*radii, 1))
        prof = [(math.sin(math.pi * i / rings), -math.cos(math.pi * i / rings)) for i in range(rings + 1)]
        prof[0], prof[-1] = (0, -1), (0, 1)
        self.lathe(prof, segs, mat, bone, m)

    def limb(self, a, b, radii, mat, bone, segs=18, sy=1.0, cap=0.55):
        """A tube from a to b. radii is [(distance along 0..1, radius)], ends are rounded."""
        a, b = Vector(a), Vector(b)
        d = b - a
        m = Matrix.Translation(a) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        length = d.length
        r0, r1 = radii[0][1], radii[-1][1]
        prof = [(0, -r0 * cap)]
        prof += [(r0 * math.sin(t), -r0 * cap * math.cos(t)) for t in (0.45, 0.85, 1.2)]
        prof += [(r, t * length) for t, r in radii]
        prof += [(r1 * math.sin(t), length + r1 * 0.55 * math.cos(t)) for t in (1.2, 0.85, 0.45)]
        prof += [(0, length + r1 * 0.55)]
        self.lathe(prof, segs, mat, bone, m, sy=sy)

    def slab(self, outline, thickness, matrix, mat, bone, bevel=0.006, segs=3, taper=None):
        """A flat outline (2D, anticlockwise) given thickness and rounded edges.
        taper(x, y) scales the thickness at a point."""
        bm = bmesh.new()
        t = taper or (lambda x, y: 1)
        lo = [bm.verts.new((x, y, -thickness / 2 * t(x, y))) for x, y in outline]
        hi = [bm.verts.new((x, y, thickness / 2 * t(x, y))) for x, y in outline]
        bm.faces.new(list(reversed(lo)))
        bm.faces.new(hi)
        n = len(outline)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new([lo[i], lo[j], hi[j], hi[i]])
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segs, profile=0.5,
                        affect="EDGES", clamp_overlap=True)
        bmesh.ops.transform(bm, matrix=matrix, verts=bm.verts)
        self.add_bm(bm, mat, bone)

    def patch(self, outline, project, mat, bone, rings=4, centre=(0, 0)):
        """Fills a closed 2D outline with rings toward its centre, then project(x, y, t) puts each
        point on a surface. t is 0 at the edge and 1 in the middle."""
        verts, faces, n = [], [], len(outline)
        cx, cy = centre
        for k in range(rings):
            t = k / rings
            for x, y in outline:
                verts.append(project(cx + (x - cx) * (1 - t), cy + (y - cy) * (1 - t), t))
        verts.append(project(cx, cy, 1))
        for k in range(rings - 1):
            for i in range(n):
                j = (i + 1) % n
                faces.append([k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i])
        k = (rings - 1) * n
        for i in range(n):
            faces.append([k + i, k + (i + 1) % n, len(verts) - 1])
        self.add(verts, faces, mat, bone)

    def strip(self, line, widths, project, mat, bone):
        """A ribbon along a 2D line, put on a surface by project(x, y, edge)."""
        verts, faces = [], []
        pts = [Vector(p) for p in line]
        for i, p in enumerate(pts):
            a, b = pts[max(i - 1, 0)], pts[min(i + 1, len(pts) - 1)]
            d = (b - a).normalized()
            n = Vector((-d.y, d.x))
            w = widths[i] / 2
            for s, e in ((-1, 0), (-0.8, 1), (0.8, 1), (1, 0)):
                q = p + n * w * s
                verts.append(project(q.x, q.y, e))
        for i in range(len(pts) - 1):
            for k in range(3):
                a = i * 4 + k
                faces.append([a, a + 4, a + 5, a + 1])
        self.add(verts, faces, mat, bone)

    # ---- result
    def to_object(self, name, materials):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        used = [k for k in materials if k in set(self.mats)]
        for k in used:
            mesh.materials.append(materials[k])
        index = {k: i for i, k in enumerate(used)}
        for poly, mat in zip(mesh.polygons, self.mats):
            poly.material_index = index[mat]
            poly.use_smooth = True
        mesh.validate()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        shares = [b if isinstance(b, dict) else {b: 1.0} for b in self.bones]
        for bone in sorted({k for b in shares for k in b}):
            g = obj.vertex_groups.new(name=bone)
            for i, b in enumerate(shares):
                if b.get(bone, 0) > 0.004:
                    g.add([i], b[bone], "REPLACE")
        return obj


def melted(balls, faces=420):
    """Joins stretched balls [(centre, radii)] into one soft skin. Returns its points and faces."""
    b = Builder()
    for centre, radii in balls:
        b.ellipsoid(centre, radii, "m", "b", 24, 16)
    mesh = bpy.data.meshes.new("melt")
    mesh.from_pydata(b.verts, [], b.faces)
    obj = bpy.data.objects.new("melt", mesh)
    bpy.context.scene.collection.objects.link(obj)
    m = obj.modifiers.new("skin", "REMESH")
    m.mode, m.voxel_size = "VOXEL", 0.0022
    m = obj.modifiers.new("soft", "SMOOTH")
    m.factor, m.iterations = 0.5, 9
    m = obj.modifiers.new("fewer", "DECIMATE")
    m.ratio = 1.0
    deps = bpy.context.evaluated_depsgraph_get()
    m.ratio = faces / max(1, sum(len(p.vertices) - 2 for p in obj.evaluated_get(deps).data.polygons))
    deps = bpy.context.evaluated_depsgraph_get()
    done = obj.evaluated_get(deps).data
    out = [v.co.copy() for v in done.vertices], [list(p.vertices) for p in done.polygons]
    bpy.data.objects.remove(obj)
    bpy.data.meshes.remove(mesh)
    return out


def fix_normals(obj, middle):
    """Point every part's faces outward. Open patches (eyes, seams) all lie on the head, so there
    outward means away from its middle."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    seen = set()
    for f in bm.faces:
        if f in seen:
            continue
        island, stack = [], [f]
        seen.add(f)
        while stack:
            g = stack.pop()
            island.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h not in seen:
                        seen.add(h)
                        stack.append(h)
        if any(e.is_boundary for g in island for e in g.edges):
            if sum(g.normal.dot(g.calc_center_median() - middle) * g.calc_area() for g in island) < 0:
                bmesh.ops.reverse_faces(bm, faces=island)
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()


def census(obj):
    count = {}
    for p in obj.data.polygons:
        name = obj.data.materials[p.material_index].name
        count[name] = count.get(name, 0) + len(p.vertices) - 2
    return count


def shrink_glb(file):
    """A point's weights fit in bytes, and so do the shading colours.
    Plain glTF: no decoder needed."""
    import json
    import struct
    raw = open(file, "rb").read()
    n = struct.unpack("<I", raw[12:16])[0]
    doc = json.loads(raw[20:20 + n])
    data = raw[28 + n:]
    views = [data[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]] for v in doc["bufferViews"]]
    done = set()
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            for key, i in prim["attributes"].items():
                a = doc["accessors"][i]
                if i in done or not (key.startswith("WEIGHTS") or key.startswith("COLOR")) or a["componentType"] == 5121:
                    continue
                done.add(i)
                fmt, top = {5126: ("f", 1.0), 5123: ("H", 65535.0)}[a["componentType"]]
                size = {"VEC3": 3, "VEC4": 4}[a["type"]] * a["count"]
                v = views[a["bufferView"]]
                assert len(v) == size * struct.calcsize(fmt) and not a.get("byteOffset")
                assert a["type"] == "VEC4"
                views[a["bufferView"]] = bytes(round(x / top * 255) for x in struct.unpack(f"<{size}{fmt}", v))
                a["componentType"], a["normalized"] = 5121, True
                a.pop("min", None), a.pop("max", None)
    out = b""
    for v, chunk in zip(doc["bufferViews"], views):
        v["byteOffset"], v["byteLength"] = len(out), len(chunk)
        out += chunk + b"\0" * (-len(chunk) % 4)
    doc["buffers"][0]["byteLength"] = len(out)
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(file, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)))
        f.write(struct.pack("<I4s", len(text), b"JSON") + text)
        f.write(struct.pack("<I4s", len(out), b"BIN\0") + out)


def weighted_normals(obj, angle=50):
    obj.data.set_sharp_from_angle(angle=math.radians(angle))
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    mod = obj.modifiers.new("WN", "WEIGHTED_NORMAL")
    mod.keep_sharp = True
    bpy.ops.object.modifier_apply(modifier=mod.name)


def bake_ao(obj, reach=0.09, strength=0.65, skip=("glass", "glint", "eye", "eyeline")):
    """Ambient occlusion in vertex colours, by casting a fixed fan of rays from each vertex."""
    mesh = obj.data
    skip_ids = {i for i, m in enumerate(mesh.materials) if m.name in skip}
    faces = [list(p.vertices) for p in mesh.polygons if p.material_index not in skip_ids]
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices], faces)
    plain = set()
    for p in mesh.polygons:
        if p.material_index in skip_ids:
            plain.update(p.vertices)
    fan = []
    count = 40
    for i in range(count):
        z = (i + 0.5) / count
        r = math.sqrt(1 - z * z)
        a = i * 2.399963
        fan.append(Vector((r * math.cos(a), r * math.sin(a), z)))
    layer = mesh.color_attributes.new("ao", "BYTE_COLOR", "POINT")
    for v in mesh.vertices:
        value = 1.0
        if v.index not in plain:
            q = v.normal.to_track_quat("Z", "Y")
            total = hit = 0.0
            for d in fan:
                w = d.z
                total += w
                loc, _, _, dist = tree.ray_cast(v.co + v.normal * 0.0015, q @ d, reach)
                if loc is not None:
                    hit += w * (1 - dist / reach)
            value = 1 - strength * min(1, 1.6 * hit / total)
        layer.data[v.index].color = (value, value, value, 1)
    mesh.color_attributes.active_color = layer
    mesh.color_attributes.render_color_index = 0


# ---- light and camera: one hard sun high on the viewer's left, dim cool fill from the right
def light_scene(scale=1.0):
    scene = bpy.context.scene
    world = bpy.data.worlds.new("space")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = srgb("#6E7C94")
    bg.inputs["Strength"].default_value = 0.22
    scene.world = world

    def aim(obj, target):
        obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()

    def area(name, loc, target, size, power, colour):
        d = bpy.data.lights.new(name, "AREA")
        d.shape, d.size, d.size_y = "RECTANGLE", *size
        d.energy, d.color = power, srgb(colour)[:3]
        o = bpy.data.objects.new(name, d)
        o.location = loc
        scene.collection.objects.link(o)
        aim(o, target)
        return o

    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.angle, sun.color = 4.3, math.radians(1.2), srgb("#FFF6EA")[:3]
    so = bpy.data.objects.new("sun", sun)
    so.location = (-2.4, -2.6, 3.4)
    scene.collection.objects.link(so)
    aim(so, (0, 0, 0.6))
    area("window", (-1.5, -1.7, 1.5), (0, 0, 0.75), (0.35, 1.3), 9, "#FFFFFF")
    area("fill", (2.2, -1.4, 0.9), (0, 0, 0.6), (1.2, 1.6), 24, "#C9D3E8")
    area("rim", (1.1, 1.9, 1.7), (0, 0, 0.7), (0.5, 1.8), 26, "#C6D8FF")
    area("rim_left", (-1.6, 1.6, 1.0), (0, 0, 0.6), (0.4, 1.6), 16, "#C6D8FF")


def camera(loc, target, lens=85):
    d = bpy.data.cameras.new("cam")
    d.lens = lens
    o = bpy.data.objects.new("cam", d)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o)
    bpy.context.scene.camera = o
    return o


def render_setup(samples):
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.samples = samples
    s.cycles.seed = 7
    s.cycles.use_denoising = True
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        s.cycles.device = "GPU"
    except Exception as e:  # another machine: the CPU gives the same picture, slower
        print("rendering on the CPU:", e)
    s.render.film_transparent = True
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA"
    s.view_settings.exposure = 0.3
    for name in ("Khronos PBR Neutral", "Standard"):
        try:
            s.view_settings.view_transform = name
            break
        except TypeError:
            continue


def shoot(png, w, h):
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    s.render.filepath = png
    bpy.ops.render.render(write_still=True)


def webp(png, out, quality=86, height=None):
    cmd = ["cwebp", "-quiet", "-q", str(quality), "-alpha_q", "95", "-m", "6"]
    if height:
        cmd += ["-resize", "0", str(height)]
    subprocess.run(cmd + [png, "-o", out], check=True)
