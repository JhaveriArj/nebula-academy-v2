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
| `robot-arena.glb` | a kit: `core`, `body_<robot>`, `frame_` and `roll_<width>`, `tower_` and `fly_<launcher>`, `feeder`, `ring`, `head`, `mast`, `stage`, `carriage`, `claw`, `mec_*` and `grip_*` wheels. `src/ui/arena/bots.ts` puts one robot together. Materials that end in `-paint`, `-trim` or `-sign` are grey and coloured there |
| `gym.webp`, `gym.hdr` | none. One picture taken all the way round from the middle of the field, put on simple walls by `src/ui/arena/hall.ts`, and a small one that lights the scene |
| `crowd.webp`, `content/arena/crowd.json` | `npm run art -- gym --crowd`. Everybody who watches: a cut-out of each person in the light of their own seat, and where the seats are |
| `crew.glb`, `crew.webp` | `npm run art -- gym --crew`. The people and the table near the field, with the hall's light already in their picture, so they cost very little to draw |
| `field-plain.glb` | none |
| `field-biobuzz.glb` | `hive_red` `hive_blue` (tilt on X about the pivot; modelled level, code sets plus or minus 30 degrees) |
| `mascot.glb` | armature only. Every pose is made in code, in `src/ui/three/run/` (`actor.ts` moves the bones, `nebula-acts.ts` decides what to do) |

Each robot and field is baked to two pictures: `<name>-color.webp`, and `<name>-orm.webp` (soft shadow in
red, roughness in green, metal in blue). Fine surface grain comes from the shared `grain-*.webp`.
`src/ui/three/materials.ts` puts them together by material name. Meshes are packed with meshopt by
`scripts/pack-glb.mjs`. Its decoder ships with the site, so the strict security policy still holds.

| Command | What it does |
|---|---|
| `robot_club.py -- hero --shots --bake` | hero robot: pictures, baked sheets, raw `.glb` |
| `robot_club.py -- hero --field --bake` | the lighter club robot for the practice field |
| `turntable.py -- out.mp4` | one turn of the hero robot, as a video for review |

## Quality levels

`src/ui/three/base.ts` times each drawing. High adds a gentle glow and smoother edges. If a drawing takes
over 14 ms it drops to medium, then to a few less dots and no shadows. Only a computer that stays slow gets soft dots, then pictures. Settings can fix the level.

Glow counts one point as at most 5 times white. Polished metal has glints hundreds of times
brighter, and without that limit they fill the screen with haze.

## Budgets

Home: first scene under 8 MB, with a finished picture showing first. A lesson's field: under 4 MB.

## The gym and its people

1. `./scripts/people.sh` makes 38 invented people (about 4 minutes). They are kept in `art/renders/`, which is not in git.
2. `npm run art -- gym --crew` makes the ones who stand by the field.
3. `npm run art -- gym --crowd` makes everybody else, and writes down their seats.
4. `npm run art -- gym` makes the picture of the hall, with its stands empty. It takes about an hour. Add `--draft` to 2, 3 or 4 for a quick look.
   `npm run art -- gym --patch 0.33,0.67,0.4,0.57` draws one part of the last picture again: left, right, bottom, top.

`art/scenes/humans.py` builds each person from smooth shapes, then drops cloth on them so the clothes fold by themselves. Where the people by the field stand is in `content/arena/hall.json`.
