# Art pipeline

Every 3D model, picture and icon on the site is built by a Python script in `art/scenes/`, run by
Blender with no window. No bought models, no AI-generated images, no hand edits to exported files.

```sh
npm run art -- mascot          # one asset: .blend, .glb and renders
npm run art -- mascot --draft  # quick, small renders while working
npm run art -- all
```

This runs `Blender --background --factory-startup --python-exit-code 1 --python art/scenes/<asset>.py`.
Set `BLENDER` if the app is not in `/Applications`. Random seeds are fixed, so a rebuild matches.

| Goes to | What |
|---|---|
| `art/blend/<asset>.blend` | the scene, for looking at by hand |
| `public/3d/<asset>.glb` | what Three.js loads |
| `public/art/<name>.webp` | pre-rendered pictures and fallbacks |
| `art/renders/` | raw PNG, not in git |

## Units and axes

Metres. Blender X is the simulator's x, Blender Y is the simulator's y, Z is up. A field model's
origin is the centre of the field at the top of the tiles. A robot's origin is the centre of its
18 in footprint on the floor, and it faces +Y (simulator heading 0). The glTF exporter turns Z up
into Y up, so in Three.js forward is -Z.

Field sizes come from `content/season/biobuzz.json`, the same file the simulator reads.

## Files and the parts code moves

Named parts are separate objects whose origin is their pivot. Everything else is joined.

| File | Moving parts |
|---|---|
| `robot-tank.glb` | `wheel_fl` `wheel_fr` `wheel_bl` `wheel_br` (spin on X), `arm` (X), `claw_l` `claw_r` (Z) |
| `robot-club.glb` | the same wheels, `intake` (X), `flywheel_1` `flywheel_2` (X), `feeder` (X), `flap` (X), `arm`, `claw_l`, `claw_r` |
| `field-plain.glb` | none |
| `field-biobuzz.glb` | `hive_red` `hive_blue` (tilt on X about the pivot; modelled level, code sets plus or minus 30 degrees) |
| `mascot.glb` | armature with clips `idle` `point` `think` `confused` `wave` `celebrate` |
| `path-world.glb` | empties `stop_01` to `stop_10` (where each lesson is), `cam_00` to `cam_10` and `look_00` to `look_10` (camera places and targets), `mascot_spot`, `robot_spot` |

Shading is plain glTF metal/rough, with baked ambient occlusion in vertex colours so the models sit
in their light without heavy textures. No Draco or KTX2: their decoders need a looser security policy.

Budget: `path-world` + `mascot` + `robot-club` together under 3 MB.
