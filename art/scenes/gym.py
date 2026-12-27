"""The hall the arena stands in: a school gym, path traced once as a picture all the way round, from the middle
of the field. src/ui/arena/hall.ts throws the picture back onto the same floor, stands, walls and roof, so it
has the right depth from every camera and costs almost nothing to draw.

  public/3d/gym.webp        8192 wide, the colours as a camera would see them
  public/3d/gym-small.webp  4096 wide, for the lighter mode
  public/3d/gym.hdr         512 wide, what metal and plastic reflect

Shapes here and in content/arena/hall.json are the same numbers. No real school, team or sponsor is shown.
Blender X is red to blue, -Y is the audience."""
import json
import os
import random
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
import humans

DRAFT = '--draft' in sys.argv
HALL = json.load(open(path('content/arena/hall.json')))
FLOOR, HX, YN, YF, TOP = HALL['floor'], HALL['halfWidth'], HALL['near'], HALL['far'], HALL['roof']
R = random.Random(11) if 'random' in globals() else __import__('random').Random(11)
reset()
sc = bpy.context.scene


def mat(name, color, rough=0.6, metal=0.0, emit=0.0, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if coat:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.12
    if emit:
        b.inputs['Emission Color'].default_value = (*color, 1)
        b.inputs['Emission Strength'].default_value = emit
    return m


def bsdf(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def box(x0, y0, z0, x1, y1, z1, m, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    o = bpy.context.object
    o.scale = (abs(x1 - x0), abs(y1 - y0), abs(z1 - z0))
    bpy.ops.object.transform_apply(location=False, rotation=False)
    o.data.materials.append(m)
    if bevel:
        b = o.modifiers.new('b', 'BEVEL')
        b.width, b.segments = bevel, 2
    return o


def bar(a, b, r, m, sides=8):
    a, b = Vector(a), Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=r, depth=(b - a).length, location=(a + b) / 2)
    o = bpy.context.object
    o.rotation_euler = (b - a).to_track_quat('Z', 'Y').to_euler()
    o.data.materials.append(m)
    return o


def text(words, at, size, m, turn=0.0, width=None):
    c = bpy.data.curves.new('t', 'FONT')
    c.body, c.size, c.align_x, c.align_y, c.extrude = words, size, 'CENTER', 'CENTER', 0.002
    try:
        c.font = bpy.data.fonts.load('/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf', check_existing=True)
    except RuntimeError:
        pass
    o = bpy.data.objects.new('t', c)
    o.location, o.rotation_euler = at, (math.pi / 2, 0, turn)
    sc.collection.objects.link(o)
    o.data.materials.append(m)
    return o


# ---------------------------------------------------------------- floor
def maple():
    """Long maple strips, sealed and shiny, with scuffs."""
    m = mat('maple', (0.5, 0.3, 0.14), 0.3)
    nt = m.node_tree
    b = bsdf(m)
    co = node(nt, 'ShaderNodeTexCoord').outputs['Object']
    # Strips run across the hall, 57 mm wide.
    brick = nt.nodes.new('ShaderNodeTexBrick')
    brick.inputs['Color1'].default_value = (0.0, 0, 0, 1)
    brick.inputs['Color2'].default_value = (1, 1, 1, 1)
    brick.inputs['Mortar'].default_value = (0.5, 0.5, 0.5, 1)
    brick.inputs['Scale'].default_value = 1
    brick.inputs['Brick Width'].default_value = 0.95
    brick.inputs['Row Height'].default_value = 0.057
    brick.inputs['Mortar Size'].default_value = 0.0007
    brick.offset = 0.37
    nt.links.new(co, brick.inputs['Vector'])
    stretch = nt.nodes.new('ShaderNodeMapping')
    stretch.inputs['Scale'].default_value = (1.5, 28, 1)
    nt.links.new(co, stretch.inputs[0])
    wood = node(nt, 'ShaderNodeTexNoise', {'Vector': stretch.outputs[0], 'Scale': 3.0, 'Detail': 7.0, 'Distortion': 0.8})
    mix = math_(nt, 'ADD', math_(nt, 'MULTIPLY', brick.outputs['Color'], 0.55), math_(nt, 'MULTIPLY', wood.outputs[0], 0.5))
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[0].position = (0.36, 0.195, 0.082, 1), 0.12
    ramp.color_ramp.elements[1].color, ramp.color_ramp.elements[1].position = (0.68, 0.44, 0.225, 1), 0.92
    nt.links.new(mix, ramp.inputs[0])
    dark = nt.nodes.new('ShaderNodeMixRGB')
    dark.blend_type = 'MULTIPLY'
    dark.inputs[2].default_value = (0.35, 0.27, 0.2, 1)
    nt.links.new(brick.outputs['Fac'], dark.inputs[0])
    nt.links.new(ramp.outputs[0], dark.inputs[1])
    nt.links.new(dark.outputs[0], b.inputs['Base Color'])
    scuff = node(nt, 'ShaderNodeTexNoise', {'Vector': co, 'Scale': 1.7, 'Detail': 9.0, 'Roughness': 0.7})
    nt.links.new(math_(nt, 'ADD', 0.13, math_(nt, 'MULTIPLY', scuff.outputs[0], 0.24)), b.inputs['Roughness'])
    return m


box(-HX, YN, FLOOR - 0.1, HX, YF, FLOOR, maple())
paint = lambda c: mat('paint', c, 0.28)
black, navy, red, white, blue = paint((0.012, 0.012, 0.014)), paint((0.02, 0.05, 0.16)), paint((0.42, 0.02, 0.025)), paint((0.7, 0.7, 0.68)), paint((0.02, 0.09, 0.42))


def line(x0, y0, x1, y1, w, m, lift=0.0008):
    n = Vector((y0 - y1, x1 - x0, 0)).normalized() * w / 2
    me = bpy.data.meshes.new('l')
    me.from_pydata([(x0 + n.x, y0 + n.y, FLOOR + lift), (x0 - n.x, y0 - n.y, FLOOR + lift), (x1 - n.x, y1 - n.y, FLOOR + lift), (x1 + n.x, y1 + n.y, FLOOR + lift)], [], [(0, 1, 2, 3)])
    o = bpy.data.objects.new('l', me)
    o.data.materials.append(m)
    sc.collection.objects.link(o)


def arc(cx, cy, r, a0, a1, w, m, n=64, lift=0.0008):
    p = [(cx + r * math.cos(a0 + (a1 - a0) * i / n), cy + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]
    for a, b in zip(p, p[1:]):
        line(*a, *b, w, m, lift)


# A basketball court, end to end along X. The field covers the middle circle.
CX, CY = 12.8, 7.6
for a in ((-CX, -CY + 1.2, CX, -CY + 1.2), (-CX, CY - 1.2, CX, CY - 1.2), (-CX, -CY + 1.2, -CX, CY - 1.2), (CX, -CY + 1.2, CX, CY - 1.2), (0, -CY + 1.2, 0, CY - 1.2)):
    line(*a, 0.05, black)
for s in (-1, 1):
    line(s * CX, -1.83, s * (CX - 5.8), -1.83, 0.05, black)
    line(s * CX, 1.83, s * (CX - 5.8), 1.83, 0.05, black)
    line(s * (CX - 5.8), -1.83, s * (CX - 5.8), 1.83, 0.05, black)
    arc(s * (CX - 5.8), 0, 1.83, 0, math.tau, 0.05, black)
    arc(s * (CX - 1.6), 0, 6.02, math.pi / 2, math.pi / 2 + s * math.pi, 0.05, navy)
    line(s * 9.0, -CY + 1.2, s * 9.0, CY - 1.2, 0.05, red, 0.0006)      # volleyball
# The two alliance areas: 97 in along the field, 54 in deep, in tape.
for s, m in ((-1, mat('tape r', (0.5, 0.015, 0.02), 0.5)), (1, mat('tape b', (0.01, 0.09, 0.5), 0.5))):
    x0, x1, y = s * 1.86, s * (1.86 + 1.3715), 1.232
    line(x0, -y, x1, -y, 0.05, m, 0.0016); line(x0, y, x1, y, 0.05, m, 0.0016); line(x1, -y - 0.025, x1, y + 0.025, 0.05, m, 0.0016)
# Cables from the scoring table to the field, taped down.
tape = mat('gaffer', (0.02, 0.02, 0.022), 0.75)
line(0.9, 1.85, 1.2, HALL['table']['y'], 0.10, tape, 0.002)

# ---------------------------------------------------------------- walls
block = mat('block', (0.60, 0.585, 0.54), 0.72)
nt = block.node_tree
co = node(nt, 'ShaderNodeTexCoord').outputs['Object']
for_x = nt.nodes.new('ShaderNodeCombineXYZ')
sp = node(nt, 'ShaderNodeSeparateXYZ', {0: co})
nt.links.new(math_(nt, 'ADD', sp.outputs[0], sp.outputs[1]), for_x.inputs[0])
nt.links.new(sp.outputs[2], for_x.inputs[1])
br = nt.nodes.new('ShaderNodeTexBrick')
br.inputs['Color1'].default_value = (0.60, 0.585, 0.535, 1)
br.inputs['Color2'].default_value = (0.565, 0.55, 0.505, 1)
br.inputs['Mortar'].default_value = (0.40, 0.39, 0.36, 1)
br.inputs['Scale'].default_value = 1
br.inputs['Brick Width'].default_value, br.inputs['Row Height'].default_value, br.inputs['Mortar Size'].default_value = 0.4, 0.2, 0.006
nt.links.new(for_x.outputs[0], br.inputs['Vector'])
nt.links.new(br.outputs[0], bsdf(block).inputs['Base Color'])
bump = node(nt, 'ShaderNodeBump', {'Height': br.outputs['Fac'], 'Strength': 0.5, 'Distance': 0.004})
bump.invert = True
nt.links.new(bump.outputs[0], bsdf(block).inputs['Normal'])
band = mat('band', (0.025, 0.05, 0.14), 0.45)
W = 0.3
box(-HX - W, YN - W, FLOOR, -HX, YF + W, TOP, block)
box(HX, YN - W, FLOOR, HX + W, YF + W, TOP, block)
box(-HX, YN - W, FLOOR, HX, YN, TOP, block)
# The far wall has a strip of high windows with daylight in them.
WZ0, WZ1 = 5.4, 7.0
box(-HX, YF, FLOOR, HX, YF + W, WZ0, block)
box(-HX, YF, WZ1, HX, YF + W, TOP, block)
frame = mat('frame', (0.10, 0.10, 0.11), 0.4, 0.6)
sky = mat('sky', (0.80, 0.90, 1.0), 1, 0, 9)
box(-HX, YF + W + 0.05, WZ0 - 0.2, HX, YF + W + 0.1, WZ1 + 0.2, sky)
x = -HX
while x <= HX:
    box(x - 0.05, YF + 0.05, WZ0, x + 0.05, YF + W - 0.05, WZ1, frame)
    x += 1.5
box(-HX, YF + 0.08, 6.15, HX, YF + W - 0.08, 6.21, frame)
box(-HX, YF - 0.012, 3.9, HX, YF, 4.35, band)
for s in (-1, 1):
    box(s * HX, YN, 3.9, s * (HX - 0.012), YF, 4.35, band)
# Blue pads along the two end walls.
pad = mat('pad', (0.02, 0.045, 0.135), 0.5)
for s in (-1, 1):
    y = -5.5
    while y < 5.4:
        box(s * HX, y + 0.012, FLOOR + 0.12, s * (HX - 0.06), y + 0.61 - 0.012, FLOOR + 1.95, pad, 0.015)
        y += 0.61
# Doors, an exit sign, a wall clock and a fire alarm.
door, steel = mat('door', (0.10, 0.045, 0.03), 0.4), mat('steel', (0.55, 0.56, 0.58), 0.3, 1.0)
for s in (-1, 1):
    for y0 in (6.4, 7.42):
        box(s * HX, y0, FLOOR, s * (HX - 0.05), y0 + 1.0, FLOOR + 2.15, door, 0.004)
        box(s * (HX - 0.05), y0 + 0.12, 1.0, s * (HX - 0.11), y0 + 0.88, 1.06, steel)
        box(s * (HX - 0.05), y0 + 0.36, 1.35, s * (HX - 0.056), y0 + 0.64, 1.95, mat('pane', (0.03, 0.035, 0.04), 0.1))
    box(s * (HX - 0.02), 7.1, 2.42, s * (HX - 0.09), 7.75, 2.64, mat('exit', (0.02, 0.35, 0.08), 0.5, 0, 0.9))
# Championship banners, made up.
cols = ((0.02, 0.045, 0.16), (0.35, 0.02, 0.03), (0.02, 0.045, 0.16), (0.50, 0.34, 0.05))
words = (('LEAGUE', 'CHAMPIONS'), ('REGIONAL', 'FINALISTS'), ('DISTRICT', 'CHAMPIONS'), ('SPIRIT', 'AWARD'))
for s in (-1, 1):
    for i in range(6):
        y = -4.6 + i * 1.75
        c = cols[(i + (s > 0)) % 4]
        box(s * (HX - 0.02), y - 0.55, 4.75, s * (HX - 0.03), y + 0.55, 6.35, mat('felt', c, 0.95))
        w = words[(i * 3 + (s > 0)) % 4]
        for k, t in enumerate((*w, str(1987 + (i * 13 + 5 * (s > 0)) % 37))):
            text(t, (s * (HX - 0.036), y, 5.95 - k * 0.38), 0.24 if k < 2 else 0.36, mat('cut', (0.75, 0.74, 0.70), 0.9), -s * math.pi / 2)

# ---------------------------------------------------------------- roof
deck = mat('deck', (0.66, 0.67, 0.67), 0.55)
o = box(-HX, YN, TOP, HX, YF, TOP + 0.1, deck)
wave = node(deck.node_tree, 'ShaderNodeTexWave', {'Scale': 3.2})
wave.bands_direction = 'Y'
nt = deck.node_tree
nt.links.new(node(nt, 'ShaderNodeTexCoord').outputs['Object'], wave.inputs[0])
nt.links.new(node(nt, 'ShaderNodeBump', {'Height': wave.outputs[0], 'Strength': 1.0, 'Distance': 0.05}).outputs[0], bsdf(deck).inputs['Normal'])
joist = mat('joist', (0.58, 0.59, 0.60), 0.5, 0.1)
x = -HX + 1.4
while x < HX:
    box(x - 0.05, YN, TOP - 0.10, x + 0.05, YF, TOP - 0.02, joist)
    box(x - 0.05, YN, TOP - 0.86, x + 0.05, YF, TOP - 0.79, joist)
    y, up = YN, True
    while y < YF - 0.5:
        bar((x, y, TOP - (0.82 if up else 0.08)), (x, y + 0.62, TOP - (0.08 if up else 0.82)), 0.016, joist, 6)
        y, up = y + 0.62, not up
    x += 1.9
duct = mat('duct', (0.60, 0.61, 0.62), 0.38, 0.85)
for y in (-6.6, 6.9):
    bar((-HX, y, TOP - 1.35), (HX, y, TOP - 1.35), 0.36, duct, 32)
    x = -HX + 1.5
    while x < HX:
        bar((x, y, TOP - 1.35), (x + 0.05, y, TOP - 1.35), 0.375, duct, 32)
        x += 1.5
# Sixteen flat LED high-bay lights.
lamp = mat('lamp', (1.0, 0.965, 0.90), 1, 0, HALL['lamp'])
for x in HALL['lampsX']:
    for y in HALL['lampsY']:
        z = TOP - 1.0
        box(x - 0.62, y - 0.20, z, x + 0.62, y + 0.20, z + 0.09, frame, 0.01)
        box(x - 0.58, y - 0.165, z - 0.012, x + 0.58, y + 0.165, z, lamp)
        for d in (-0.5, 0.5):
            bar((x + d, y, z + 0.09), (x + d, y, TOP - 0.1), 0.004, steel, 5)

# Basketball goals, folded up to the roof at both ends.
glass = mat('board', (0.75, 0.80, 0.82), 0.1)
for s in (-1, 1):
    X = s * (HX - 3.6)
    box(X - 0.02, -0.9, TOP - 2.6, X + 0.02, 0.9, TOP - 1.55, glass)
    for y in (-0.92, 0.92):
        box(X - 0.03, y - 0.03, TOP - 2.62, X + 0.03, y + 0.03, TOP - 1.53, white)
    for z in (TOP - 2.62, TOP - 1.53):
        box(X - 0.03, -0.95, z - 0.03, X + 0.03, 0.95, z + 0.03, white)
    for y in (-0.7, 0.7):
        bar((X, y, TOP - 1.7), (X + s * 2.2, y, TOP - 0.5), 0.045, frame)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.23, minor_radius=0.011, location=(X - s * 0.38, 0, TOP - 2.35))
    bpy.context.object.data.materials.append(mat('rim', (0.6, 0.09, 0.02), 0.4))

# ---------------------------------------------------------------- bleachers and crowd
wood = mat('seat', (0.30, 0.185, 0.085), 0.42)
riser = mat('riser', (0.028, 0.042, 0.10), 0.5)
CROWD = '--crowd' in sys.argv    # Draws the cut-outs of everybody else: public/3d/crowd.webp and content/arena/crowd.json.
crowd = []                       # (who, kind, group)
CREW = '--crew' in sys.argv      # Bakes the people by the field instead of taking the picture.
folk = humans.cast()
crowd_sit = [o for n, o in sorted(folk.items()) if n.startswith('sit_')]
stand = [o for n, o in sorted(folk.items()) if n.startswith(('stand_', 'player_'))]
# Teams sit together in one shirt: (stand, from x, to x, colour).
TEAMS = ((-1, -10.6, -8.2, (0.033, 0.062, 0.174)), (-1, -7.4, -5.0, (0.174, 0.03, 0.036)), (-1, -3.6, -1.2, (0.03, 0.03, 0.033)), (-1, 2.4, 4.7, (0.033, 0.134, 0.15)),
         (-1, 5.0, 6.4, (0.59, 0.222, 0.038)), (-1, 7.6, 9.8, (0.033, 0.062, 0.174)), (1, -8.6, -6.2, (0.086, 0.04, 0.134)), (1, -4.4, -2.0, (0.033, 0.102, 0.059)), (1, 1.2, 3.6, (0.03, 0.03, 0.033)), (1, 4.2, 6.6, (0.174, 0.03, 0.036)))


def place(o, x, y, z, turn):
    c = o.copy()          # shares the mesh, so a full hall is light
    c.location, c.rotation_euler = (x, y, z), (0, 0, turn)
    sc.collection.objects.link(c)
    return c


for b in HALL['stands']:
    s = 1 if b['front'] > 0 else -1               # which way it climbs
    rows, deep, rise, x0, x1 = b['rows'], b['deep'], b['rise'], b['x0'], b['x1']
    for i in range(rows):
        y, z = b['front'] + s * i * deep, FLOOR + 0.24 + i * rise
        box(x0, y + s * 0.30, FLOOR, x1, y + s * 0.32, z + 0.16, riser)
        box(x0, y, z - 0.03 if i else FLOOR + 0.02, x1, y + s * deep, z - 0.01 if i else FLOOR + 0.05, riser)
        n = int((x1 - x0) / 1.9)
        for k in range(n):
            a = x0 + (x1 - x0) * k / n
            box(a + 0.006, y + s * 0.28, z + 0.17, a + (x1 - x0) / n - 0.006, y + s * 0.56, z + 0.215, wood, 0.006)
        x = x0 + 0.3
        while x < x1 - 0.3:
            aisle = any(abs(x - q) < 0.55 for q in b['aisles'])
            full = b['full'] * (1.12 - 0.09 * i) * (1.0 if abs(x) < 8 else 0.7)
            if not aisle and R.random() < full:
                t = next((c for w, a, e, c in TEAMS if w == s and a < x < e and i < 6), None)
                c = place(R.choice(crowd_sit), x + R.uniform(-0.05, 0.05), y + s * 0.44, z + 0.10, (math.pi if s < 0 else 0) + R.uniform(-0.3, 0.3))
                k = R.uniform(0.95, 1.06)
                c.scale = (k * R.choice((-1, 1)), k, k)
                mine = bool(t and R.random() < 0.85)
                if mine:
                    humans.team(c, t)
                crowd.append((c, 'sit', (s, t if mine else None)))
                if R.random() < 0.16:
                    k = box(x + 0.2, y + s * 0.30, z + 0.215, x + 0.42, y + s * 0.48, z + 0.46, R.choice([riser, black, pad]), 0.05)
            x += R.uniform(0.46, 0.56)
    for x in (x0, x1):
        for i in range(rows):
            y, z = b['front'] + s * i * deep, FLOOR + 0.24 + i * rise
            bar((x, y + s * 0.5, z), (x, y + s * 0.5, z + 1.05), 0.018, steel)
        bar((x, b['front'] + s * 0.5, FLOOR + 1.29), (x, b['front'] + s * (0.5 + (rows - 1) * deep), FLOOR + 1.29 + (rows - 1) * rise), 0.018, steel)

# ---------------------------------------------------------------- the event: scoring table, drapes, queue, pits
drape = mat('drape', (0.012, 0.012, 0.015), 0.95)
t = HALL['table']
cover = mat('cover', (0.016, 0.018, 0.03), 0.9)
desk = [box(-2.6, t['y'], FLOOR, 2.6, t['y'] + 0.75, FLOOR + 0.76, cover, 0.02)]
screen = mat('screen', (0.16, 0.24, 0.36), 0.2, 0, 0.55)
for i, x in enumerate((-1.95, -0.75, 0.45, 1.65)):
    desk.append(box(x - 0.18, t['y'] + 0.28, FLOOR + 0.77, x + 0.18, t['y'] + 0.52, FLOOR + 0.785, steel))
    q = box(x - 0.18, -0.005, -0.12, x + 0.18, 0.005, 0.12, frame)
    q.rotation_euler, q.location = (math.radians(-14), 0, 0), (x, t['y'] + 0.25, FLOOR + 0.90)
    desk.append(q)
    c = place(crowd_sit[(i * 5 + 2) % len(crowd_sit)], x + 0.08, t['y'] + 1.05, FLOOR + 0.36, R.uniform(-0.25, 0.25))
    desk.append(c)
for x, w, h in ((-1.3, 0.3, 0.05), (-0.2, 0.22, 0.03), (1.05, 0.28, 0.12), (2.25, 0.2, 0.22)):
    desk.append(box(x, t['y'] + 0.2, FLOOR + 0.762, x + w, t['y'] + 0.42, FLOOR + 0.762 + h, R.choice([black, frame, frame]), 0.008))
for s in (-1, 1):
    X = s * (HX - 1.7)
    for k in range(5):
        y = -4.3 + k * 1.2
        folds = bpy.data.meshes.new('d')
        n = 60
        vs = [(X + 0.035 * math.sin(i * 0.95 + k), y + 1.2 * i / n, z) for z in (FLOOR + 0.03, FLOOR + 1.0, FLOOR + 2.4) for i in range(n + 1)]
        folds.from_pydata(vs, [], [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(2) for i in range(n)])
        for f in folds.polygons:
            f.use_smooth = True
        o = bpy.data.objects.new('d', folds)
        o.data.materials.append(drape)
        sc.collection.objects.link(o)
        bar((X, y, FLOOR), (X, y, FLOOR + 2.45), 0.02, steel)
    bar((X, -4.3, FLOOR + 2.43), (X, 1.7, FLOOR + 2.43), 0.016, steel)
    # Teams waiting for the next match, with a robot on a cart.
    for k in range(12):
        c = place(R.choice(stand), s * (HX - 2.0 - (R.uniform(2.3, 4.9) - 2.3) * 0.16), -4.0 + k * 0.46 + R.uniform(-0.2, 0.2), FLOOR, -s * math.pi / 2 + R.uniform(-0.9, 0.9))
        c.scale.x = R.choice((-1, 1))
        if R.random() < 0.6:
            humans.team(c, (0.033, 0.062, 0.174) if k < 5 else (0.174, 0.030, 0.036) if k < 9 else (0.034, 0.034, 0.036))
        crowd.append((c, 'stand', ('end', s)))
    cx, cy = s * (HX - 0.7), 3.2
    for z in (0.18, 0.80):
        box(cx - 0.42, cy - 0.32, FLOOR + z, cx + 0.42, cy + 0.32, FLOOR + z + 0.03, black)
    for a in (-0.4, 0.4):
        for c in (-0.3, 0.3):
            bar((cx + a, cy + c, FLOOR + 0.06), (cx + a, cy + c, FLOOR + 0.82), 0.014, steel)
    box(cx - 0.2, cy - 0.21, FLOOR + 0.87, cx + 0.2, cy + 0.21, FLOOR + 0.96, steel, 0.01)
    box(cx - 0.17, cy - 0.1, FLOOR + 0.96, cx + 0.17, cy + 0.16, FLOOR + 1.16, frame, 0.01)
# A roll-up projector screen on the far wall. hall.ts puts the live score on it.
S = HALL['screen']
box(S['x'] - S['wide'] / 2 - 0.06, YF - 0.13, S['z'] - S['high'] / 2 - 0.06, S['x'] + S['wide'] / 2 + 0.06, YF - 0.05, S['z'] + S['high'] / 2 + 0.06, black)
box(S['x'] - S['wide'] / 2, YF - 0.14, S['z'] - S['high'] / 2, S['x'] + S['wide'] / 2, YF - 0.13, S['z'] + S['high'] / 2, mat('proj', (0.5, 0.55, 0.62), 0.9, 0, 0.35))

# People standing at the top of the stands. Nothing stands on the open floor: the site throws this picture onto plain
# shapes, and a bag in the middle of the floor would be smeared along it.
for b in HALL['stands']:
    s = 1 if b['front'] > 0 else -1
    top_y, top_z = b['front'] + s * (b['rows'] * b['deep'] + 0.35), FLOOR + 0.24 + (b['rows'] - 1) * b['rise']
    box(b['x0'], b['front'] + s * b['rows'] * b['deep'], FLOOR, b['x1'], top_y + s * 0.45, top_z, riser)
    x = b['x0'] + 0.5
    while x < b['x1'] - 0.4:
        if R.random() < 0.8:
            c = place(R.choice(stand), x, top_y + R.uniform(-0.1, 0.15), top_z, (math.pi if s < 0 else 0) + R.uniform(-0.6, 0.6))
            c.scale.x = R.choice((-1, 1))
            if R.random() < 0.4:
                humans.team(c, R.choice([q[3] for q in TEAMS]))
            crowd.append((c, 'stand', ('top', s)))
        x += R.uniform(0.48, 1.0)
# The people by the field. They are models on the site, so the picture has only their shadows and reflections.
crew = []
for name, x, z, lx, lz in HALL['cast']:
    c = folk[name].copy()
    c.data = c.data.copy()
    c.location, c.rotation_euler = (x, -z, FLOOR), (0, 0, math.atan2(-(lz - z), lx - x) + math.pi / 2)
    c.visible_camera = CREW
    sc.collection.objects.link(c)
    crew.append(c)
bpy.ops.object.select_all(action='DESELECT')
for o in desk:
    if o.data.users > 1:
        o.data = o.data.copy()
    o.select_set(True)
bpy.context.view_layer.objects.active = desk[0]
bpy.ops.object.convert(target='MESH')
bpy.ops.object.join()
desk = bpy.context.object
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
desk.name = 'table_high'
desk.visible_camera = CREW
crew.append(desk)
NAMES = [q[0] for q in HALL['cast']] + ['table']

# The field itself darkens and tints the floor round it, but is not in the picture.
grey = mat('tile', (0.16, 0.16, 0.165), 0.9)
f = [box(-1.8288, -1.8288, FLOOR + 0.001, 1.8288, 1.8288, 0, grey)]
clear = mat('poly', (0.8, 0.85, 0.88), 0.1)
bsdf(clear).inputs['Alpha'].default_value = 0.25
for a in ((-1.83, -1.83, 1.83, -1.82), (-1.83, 1.82, 1.83, 1.83), (-1.83, -1.83, -1.82, 1.83), (1.82, -1.83, 1.83, 1.83)):
    f.append(box(a[0], a[1], 0, a[2], a[3], 0.29, clear))
for o in f:
    o.visible_camera = False

# The crowd is not in the picture either: the site puts a cut-out of each person at their own seat.
for c, kind, group in crowd:
    c.visible_camera = False


def draw_crowd():
    cols, rows, cw, ch, up = 12, 8, 160, 208, 2
    high = {'sit': 1.46, 'stand': 2.0}
    groups = {}
    for i, (c, kind, group) in enumerate(crowd):
        groups.setdefault((kind, group), []).append(i)
    total, room = len(crowd), cols * rows
    share = {g: max(2, int(len(m) / total * (room - 2 * len(groups))) + 1) for g, m in groups.items()}
    while sum(share.values()) > room:
        share[max(share, key=share.get)] -= 1
    while sum(share.values()) < room:
        g = max(groups, key=lambda q: len(groups[q]) / share[q])
        share[g] += 1
    pick, cell_of, last = random.Random(5), {}, None
    cells = []
    for g, members in groups.items():
        n = min(share[g], len(members))
        chosen = [members[int((k + 0.5) * len(members) / n)] for k in range(n)]
        base = len(cells)
        cells += chosen
        for i in members:
            k = chosen.index(i) if i in chosen else pick.choice([q for q in range(n) if q != last] or [0])
            cell_of[i], last = (base + k, 0 if i in chosen else pick.choice((0, 1))), k
    bpy.context.view_layer.update()
    seats = []
    for i, (c, kind, group) in enumerate(crowd):
        b = [c.matrix_world @ Vector(v) for v in c.bound_box]
        lo = min(v.z for v in b)
        x, y = c.matrix_world.translation.x, sum(v.y for v in b) / 8
        seats.append([round(x, 2), round(-y, 2), round(lo - 0.02, 2), *cell_of[i], round(high[kind] * c.scale.y, 2)])
    seats.sort(key=lambda q: -max(abs(q[1]) / 6, abs(q[0]) / 12))
    note = 'Made by art/scenes/gym.py --crowd. Everybody who watches: x, z and the height of their feet in metres, which cut-out in public/3d/crowd.webp, if it is turned round, and how high the cut-out is.'
    with open(path('content/arena/crowd.json'), 'w') as f:
        f.write('{\n"note": ' + json.dumps(note) + f',\n"cols": {cols}, "rows": {rows}, "wide": {round(cw / ch, 4)},\n"seats": ' + json.dumps(seats, separators=(',', ':')) + '\n}\n')
    print(len(seats), 'people', len(cells), 'cut-outs', flush=True)
    if '--seats' in sys.argv:
        return
    for o in sc.objects:
        o.visible_camera = False
    sc.render.film_transparent = True
    sc.render.use_persistent_data = True
    sc.render.resolution_x, sc.render.resolution_y = cw * up, ch * up
    sc.cycles.samples = 24 if DRAFT else 96
    cam.type, cam.sensor_fit = 'PERSP', 'VERTICAL'
    sheet = np.zeros((rows * ch, cols * cw, 4), np.float32)
    shot = path('art/renders/crowd-cell.exr')
    for k, i in enumerate(cells):
        c, kind, group = crowd[i]
        c.visible_camera = True
        b = [c.matrix_world @ Vector(v) for v in c.bound_box]
        h = high[kind] * c.scale.y
        at = Vector((c.matrix_world.translation.x, sum(v.y for v in b) / 8, min(v.z for v in b) - 0.02 + h / 2))
        co.location = (at.x * 0.45, 0, HALL['eye'])
        away = at - co.location
        co.rotation_euler = away.to_track_quat('-Z', 'Y').to_euler()
        cam.angle_y = 2 * math.atan(h / 2 / away.length)
        sc.render.filepath = shot
        bpy.ops.render.render(write_still=True)
        c.visible_camera = False
        im = bpy.data.images.load(shot, check_existing=False)
        a = np.empty(len(im.pixels), np.float32)
        im.pixels.foreach_get(a)
        bpy.data.images.remove(im)
        a = a.reshape(ch, up, cw, up, 4).mean((1, 3))
        solid = a[..., 3:] > 0.004
        a[..., :3] = np.where(solid, a[..., :3] / np.maximum(a[..., 3:], 0.004), 0)
        # The colour goes on a little past the edge, or a dark line shows round everybody.
        full = a[..., 3] > 0.5
        rgb = a[..., :3] * full[..., None]
        for _ in range(14):
            grown, weight = np.zeros_like(rgb), np.zeros(full.shape, np.float32)
            for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                grown += np.roll(rgb * full[..., None], (dy, dx), (0, 1))
                weight += np.roll(full, (dy, dx), (0, 1))
            new = ~full & (weight > 0)
            rgb[new] = grown[new] / weight[new][:, None]
            full = full | new
        rgb[~full] = rgb[full].mean(0)
        a[..., :3] = rgb
        a[:2, :, 3] = a[-2:, :, 3] = 0
        a[:, :2, 3] = a[:, -2:, 3] = 0
        r, q = k // cols, k % cols
        sheet[(rows - 1 - r) * ch:(rows - r) * ch, q * cw:(q + 1) * cw] = a
        print('cut', k, flush=True)
    out(sheet, 'crowd', 80, True)


def bake_crew():
    """public/3d/crew.glb and crew.webp: light models of the people by the field, with the light of the hall
    already on them, kept like the picture of the hall."""
    import bmesh
    S = 512 if DRAFT else 1024
    sc.render.engine = 'CYCLES'
    gpu()
    sc.cycles.samples = 96 if DRAFT else 192
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces, sc.cycles.diffuse_bounces = 6, 4
    sc.render.bake.use_selected_to_active = True
    sc.render.bake.cage_extrusion = 0.025
    sc.render.bake.max_ray_distance = 0.055
    sc.render.bake.margin = 6
    for a in ('use_pass_direct', 'use_pass_indirect', 'use_pass_diffuse', 'use_pass_transmission', 'use_pass_emit'):
        setattr(sc.render.bake, a, True)
    sc.render.bake.use_pass_glossy = False
    sheet = np.zeros((2 * S, 6 * S, 4), np.float32)
    lows = []
    for i, high in enumerate(crew):
        bpy.ops.object.select_all(action='DESELECT')
        # Clear lenses would come out as dark glasses.
        bm = bmesh.new()
        bm.from_mesh(high.data)
        lens = {k for k, m in enumerate(high.data.materials) if m.name.split('.')[0] == 'lens'}
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in lens], context='FACES')
        bm.to_mesh(high.data)
        bm.free()
        low = high.copy()
        low.data = high.data.copy()
        sc.collection.objects.link(low)
        low.select_set(True)
        bpy.context.view_layer.objects.active = low
        # Hair keeps more of its shape than cloth does.
        kinds = [m.name.split('.')[0] for m in low.data.materials]
        big = NAMES[i] == 'table'
        want = {'cloth': 7000 if big else 3200, 'skin': 7000 if big else 2800, 'hair': 5000 if big else 2400}
        sort = ['cloth' if k == 'cloth' else 'skin' if k == 'skin' else 'hair' if k == 'hair' else 'other' for k in kinds]
        bits = []
        for kind in dict.fromkeys(sort):
            o = low.copy()
            o.data = low.data.copy()
            sc.collection.objects.link(o)
            bm = bmesh.new()
            bm.from_mesh(o.data)
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if sort[f.material_index] != kind], context='FACES')
            tris = sum(len(f.verts) - 2 for f in bm.faces)
            bm.to_mesh(o.data)
            bm.free()
            if kind == 'hair':
                o.vertex_groups.new(name='locks').add([v.index for v in o.data.vertices], 1.0, 'REPLACE')
            if kind == 'skin' and not big:
                g = o.vertex_groups.new(name='head')
                g.add([v.index for v in o.data.vertices if v.co.z > 1.25], 1.0, 'REPLACE')
            m = o.modifiers.new('d', 'DECIMATE')
            m.ratio = min(1, want.get(kind, 1200 if big else 600) / max(1, tris))
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier='d')
            bits.append(o)
        bpy.data.objects.remove(low)
        bpy.ops.object.select_all(action='DESELECT')
        for o in bits:
            o.select_set(True)
        low = bits[0]
        bpy.context.view_layer.objects.active = low
        bpy.ops.object.join()
        for k in reversed(range(len(low.data.color_attributes))):
            low.data.color_attributes.remove(low.data.color_attributes[k])
        for k in reversed(range(len(low.data.uv_layers))):
            low.data.uv_layers.remove(low.data.uv_layers[k])
        low.data.uv_layers.new(name='UVMap')
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=0.0)
        bpy.ops.object.mode_set(mode='OBJECT')
        # Faces are what people look at, so they get more of the picture.
        uv = low.data.uv_layers[0].data
        gi = low.vertex_groups['head'].index if 'head' in low.vertex_groups else -1
        for p in low.data.polygons:
            if all(any(q.group == gi and q.weight > 0.5 for q in low.data.vertices[v].groups) for v in p.vertices):
                for li in p.loop_indices:
                    uv[li].uv = uv[li].uv * 1.9
        # Hair is thousands of small pieces of one colour. It needs little room.
        if 'locks' in low.vertex_groups:
            li2 = low.vertex_groups['locks'].index
            for p in low.data.polygons:
                if all(any(q.group == li2 and q.weight > 0.5 for q in low.data.vertices[v].groups) for v in p.vertices):
                    for li in p.loop_indices:
                        uv[li].uv = uv[li].uv * 0.4
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.pack_islands(margin=0.002, rotate=True, scale=True)
        bpy.ops.object.mode_set(mode='OBJECT')
        im = bpy.data.images.new(f'crew{i}', S, S, float_buffer=True, alpha=True)
        mt = bpy.data.materials.new('crew')
        mt.use_nodes = True
        t = mt.node_tree.nodes.new('ShaderNodeTexImage')
        t.image = im
        mt.node_tree.nodes.active = t
        low.data.materials.clear()
        low.data.materials.append(mt)
        for p in low.data.polygons:
            p.material_index = 0
        low.visible_camera = low.visible_diffuse = low.visible_glossy = low.visible_shadow = low.visible_transmission = False
        high.select_set(True)
        bpy.context.view_layer.objects.active = low
        bpy.ops.object.bake(type='COMBINED', pass_filter={'DIRECT', 'INDIRECT', 'DIFFUSE', 'TRANSMISSION', 'EMIT'}, use_selected_to_active=True)
        px = np.empty(S * S * 4, np.float32)
        im.pixels.foreach_get(px)
        px = px.reshape(S, S, 4)
        cx, cy = i % 6, i // 6
        sheet[cy * S:(cy + 1) * S, cx * S:(cx + 1) * S] = px
        uvs = np.empty(len(uv) * 2, np.float32)
        uv = low.data.uv_layers[0].data
        uvs = np.empty(len(uv) * 2, np.float32)
        uv.foreach_get('uv', uvs)
        uvs = uvs.reshape(-1, 2) * (1 / 6, 1 / 2) + (cx / 6, cy / 2)
        uv.foreach_set('uv', uvs.astype(np.float32).ravel())
        low.location, low.rotation_euler = (0, 0, 0), (0, 0, 0)
        low.name = low.data.name = NAMES[i] + '_'
        lows.append(low)
        print('baked', NAMES[i], len(low.data.polygons), 'faces', flush=True)
    # Black between the islands bleeds in when the picture is made smaller, so it is filled from the average.
    empty = sheet[..., 3] < 0.5
    sheet[empty, :3] = sheet[~empty, :3].mean(0)
    out(sheet, 'crew', 82)
    one = bpy.data.materials.new('crew_skin')
    bpy.ops.object.select_all(action='DESELECT')
    for o in lows:
        o.data.materials.clear()
        o.data.materials.append(one)
        o.name = o.name[:-1]
        o.select_set(True)
    raw = path('art/renders/crew.raw.glb')
    for c in crew:
        c.name = 'high_' + c.name
    for o, name in zip(lows, NAMES):
        old = bpy.data.objects.get(name)
        if old and old != o:
            old.name = 'lib_' + name
        o.name = name
    bpy.ops.export_scene.gltf(filepath=raw, use_selection=True, export_apply=True, export_yup=True, export_materials='EXPORT', export_normals=False)
    subprocess.run(['node', path('scripts/pack-glb.mjs'), raw, path('public/3d/crew.glb')], check=True)
    print('crew.glb', os.path.getsize(path('public/3d/crew.glb')) // 1024, 'KB')


import numpy as np


# The picture keeps linear light in a square root, so the site can light it and tone it like everything else.
def out(a, name, q, see_through=False):
    h, ww = a.shape[:2]
    i = bpy.data.images.new(name, ww, h, alpha=see_through)
    i.colorspace_settings.name = 'Non-Color'
    b = np.ones((h, ww, 4), dtype=np.float32)
    b[..., :3] = np.sqrt(np.clip(a[..., :3] / HALL['white'], 0, 1))
    if see_through:
        b[..., 3] = np.clip(a[..., 3], 0, 1)
        i.alpha_mode = 'CHANNEL_PACKED'
    i.pixels.foreach_set(b.ravel())
    p = path(f'art/renders/{name}.png')
    i.file_format, i.filepath_raw = 'PNG', p
    i.save()
    subprocess.run(['cwebp', '-quiet', '-q', str(q), '-m', '6', '-sharp_yuv', *(['-exact'] if see_through else []), p, '-o', path(f'public/3d/{name}.webp')], check=True)
    print(name, ww, os.path.getsize(path(f'public/3d/{name}.webp')) // 1024, 'KB')


# ---------------------------------------------------------------- the picture
sc.world = bpy.data.worlds.new('hall')
sc.world.use_nodes = True
next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND').inputs[1].default_value = 0
cam = bpy.data.cameras.new('c')
cam.type, cam.panorama_type = 'PANO', 'EQUIRECTANGULAR'
co = bpy.data.objects.new('c', cam)
co.location, co.rotation_euler = (0, 0, HALL['eye']), (math.pi / 2, 0, 0)
sc.collection.objects.link(co)
sc.camera = co
if CREW:
    bake_crew()
    sys.exit()
sc.render.engine = 'CYCLES'
gpu()
sc.cycles.samples = 24 if DRAFT else 200
sc.cycles.use_denoising = True
sc.cycles.use_adaptive_sampling = True
sc.cycles.adaptive_threshold = 0.04 if DRAFT else 0.015
sc.cycles.max_bounces, sc.cycles.diffuse_bounces = 8, 5
sc.cycles.sample_clamp_indirect = 6
w = 4096 if DRAFT else 8192
sc.render.resolution_x, sc.render.resolution_y = w, w // 2
sc.render.image_settings.file_format = 'OPEN_EXR'
sc.render.image_settings.color_depth = '16'
raw = path('art/renders/gym.exr')
if CROWD:
    draw_crowd()
    sys.exit()


def pixels(f):
    im = bpy.data.images.load(f)
    a = np.empty(len(im.pixels), dtype=np.float32)
    im.pixels.foreach_get(a)
    return a.reshape(w // 2, w, 4)


# `--patch 0.35,0.42,0.38,0.51` draws only that part again (left, right, from the bottom up) and puts it in the last picture.
if '--patch' in sys.argv:
    whole = pixels(raw)
    for n, q in enumerate(sys.argv[sys.argv.index('--patch') + 1:]):
        x0, x1, y0, y1 = map(float, q.split(','))
        sc.render.use_border, sc.render.use_crop_to_border = True, False
        sc.render.border_min_x, sc.render.border_max_x, sc.render.border_min_y, sc.render.border_max_y = x0, x1, y0, y1
        sc.render.filepath = path(f'art/renders/gym-patch-{n}.exr')
        bpy.ops.render.render(write_still=True)
        part = pixels(sc.render.filepath)
        cut = np.s_[int(y0 * w / 2) + 3:int(y1 * w / 2) - 3, int(x0 * w) + 3:int(x1 * w) - 3]
        whole[cut] = part[cut]
        print('patch', n, flush=True)
    im = bpy.data.images.new('whole', w, w // 2, float_buffer=True, alpha=True)
    im.pixels.foreach_set(whole.ravel())
    im.file_format, im.filepath_raw = 'OPEN_EXR', raw
    im.save()
else:
    sc.render.filepath = raw
    bpy.ops.render.render(write_still=True)

import numpy as np
img = bpy.data.images.load(raw)
px = np.empty(len(img.pixels), dtype=np.float32)
img.pixels.foreach_get(px)
px = px.reshape(w // 2, w, 4)
print('light: middle', np.percentile(px[..., :3], [5, 25, 50, 75, 95, 99.5]).round(3))
# What shiny things reflect: small, with the lamps as bright as they are.
# A patch leaves it alone: it holds the crowd, who are not in the picture.
k = w // 512
low = px.reshape(256, k, 512, k, 4).mean((1, 3))
env = bpy.data.images.new('env', 512, 256, float_buffer=True, alpha=False)
low[..., 3] = 1
env.pixels.foreach_set(low.ravel())
env.file_format, env.filepath_raw = 'HDR', path('public/3d/gym.hdr')
if '--patch' not in sys.argv:
    env.save()
out(px, 'gym', 72)
out(px.reshape(w // 4, 2, w // 2, 2, 4).mean((1, 3)), 'gym-small', 70)
