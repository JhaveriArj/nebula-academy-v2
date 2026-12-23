"""A short video of the hero robot turning once. Not on the site: it is for looking at the model.

    Blender --background --factory-startup --python art/scenes/turntable.py -- /path/to/robot.mp4
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
from forge import studio                     # noqa: E402
from kit import reset, shoot                 # noqa: E402
from robot_club import VIEWS, club           # noqa: E402

FRAMES = 96
out = sys.argv[sys.argv.index('--') + 1]
reset()
parts = club()
studio()
cam, look, fov = VIEWS['hero']
shoot('turntable-first', (960, 720), cam, look, fov, samples=24)     # sets up the renderer
lens = bpy.data.cameras.new('turntable')
lens.sensor_fit, lens.angle, lens.clip_start = 'VERTICAL', math.radians(fov), 0.02
eye = bpy.data.objects.new('turntable', lens)
eye.location = cam
eye.rotation_euler = (Vector(look) - Vector(cam)).to_track_quat('-Z', 'Y').to_euler()
bpy.context.scene.collection.objects.link(eye)
bpy.context.scene.camera = eye
spin = bpy.data.objects.new('spin', None)
bpy.context.scene.collection.objects.link(spin)
for o in parts:
    if o.parent is None:
        o.parent = spin
sc = bpy.context.scene
sc.frame_start, sc.frame_end, sc.render.fps = 1, FRAMES, 24
sc.render.use_persistent_data = True
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
for f, turn in ((1, 0), (FRAMES + 1, 2 * math.pi)):
    spin.rotation_euler.z = turn
    spin.keyframe_insert('rotation_euler', index=2, frame=f)
settings = sc.render.image_settings
if hasattr(settings, 'media_type'):
    settings.media_type = 'VIDEO'
settings.file_format = 'FFMPEG'
sc.render.ffmpeg.format, sc.render.ffmpeg.codec, sc.render.ffmpeg.constant_rate_factor = 'MPEG4', 'H264', 'HIGH'
sc.render.filepath = out
bpy.ops.render.render(animation=True)
print('webp turntable', os.path.getsize(out) // 1024, 'KB')
