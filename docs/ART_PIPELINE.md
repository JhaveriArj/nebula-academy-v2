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
| `station.glb` | none. Four meshes: `deck`, `over`, `dome` and `outside`. Each point holds its baked light (`_light`: lamps, sky, planet) and glow (`_glow`: lines of light, team colors, small lamps), so code can turn each one up or down alone |
| `fliers.glb` | `drone`, `fan` (spins on Y), `rock_0` to `rock_2`, `ship`. Loaded after the arena is ready |
| `bay.glb` | none. The workshop the Garage shows. Loaded when the Garage opens |
| `space.webp`, `planet.webp` | none. The nebula all the way round (the page opens with `space-small.webp` and changes to `space.webp` a moment later), and the ringed planet cut out for a card far outside the dome |
| `station-env.webp`, `bay-env.webp` | small pictures of everything round about, which light the robots and show in shiny metal |
| `hull.webp`, `hull-bumps.webp` | worn plates: color in red, roughness in green, and the slopes of seams and scratches |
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

## The space station

1. `npm run art -- space` paints the nebula and the planet. Needs `cwebp`. Add `--draft` for a quick look.
2. `npm run art -- station --skin` makes the worn plates.
3. `npm run art -- station` builds the dome, the deck and what is docked outside, and bakes the light into their points. About 90 seconds.
4. `npm run art -- station --things` makes the drones, rocks, freighter and the Garage's workshop. Add `--bay` for the workshop alone.

`npm run art -- station --look a --draft` makes a still of one of the three first designs: a, b or c.

Every size, color and direction is in `content/arena/station.json`, which `src/ui/arena/station.ts` reads too, so the
baked light and the live shine always agree. The three light sources are kept apart in the file. That is how the lamps
can drop before GO, or the lines of light turn blue, without baking anything twice.

Near parts are real 3D, the docked arms outside are simpler 3D, and the nebula is a picture. The planet is a card 320 m
away, so it moves against the stars when the camera moves.
