# Art sources and licenses

Every picture the site loads, where it came from, and its license. Add a row when you add a
picture. "Primitives" means built in Blender from its own cubes, cylinders, spheres and
modifiers by a script in `art/scenes/`: no downloaded models, textures, HDRIs or generated
meshes. How to re-render: `docs/ART_PIPELINE.md`.

| Picture (public/art) | Source | Made with | License |
|---|---|---|---|
| `*.svg` (robots, tile, elements, goal zone, badges, loading) | Hand-drawn SVG for this project | Text editor | Same as the repo |
| `logo.png` | The mascot as supplied by the team | — | The team's own |
| `mascot-*.webp`, `mascot-*.png` | Resized from `art-source/mascot-4x.png`, which is `logo.png` cropped to the character and scaled to 1108 px wide | — | The team's own |
| `icons/*` | Drawn for this project from the mascot | — | Same as the repo |
| `robot-mecanum`, `robot-tank` `.webp`, `@2x.webp` | `art/scenes/robot.py`, saved as `art/blend/robot-mecanum.blend` and `robot-tank.blend` | Blender 5.2, Cycles, primitives | Same as the repo |
| `badge-t0` … `badge-t5` `.webp`, `@2x.webp` | `art/scenes/badges.py`, saved as `art/blend/badges.blend` | Blender 5.2, Cycles, primitives | Same as the repo |
| `field-tile`, `element-cube`, `element-ball` `.webp`, `@2x.webp` | `art/scenes/field.py`, saved as `art/blend/field.blend` | Blender 5.2, Cycles, primitives and procedural noise | Same as the repo |

## The rebuilt site (2026-12)

All of these are built by scripts in `art/scenes/` from primitives and procedural noise. No downloaded
models, textures or HDRIs, and no AI-generated images. The official field CAD was used to take
measurements only. None of it is here, and the numbers are in `content/season/biobuzz.json`.

| File | Source | License |
|---|---|---|
| `public/3d/robot-hero.*`, `robot-club.*` | `forge.py`, `robot_club.py`. An original design, not a copy of the team's robot | Same as the repo |
| `public/3d/robot-tank.*` | `forge.py`, `robot_tank.py` | Same as the repo |
| `public/3d/field-*`, `floor-*`, `balls.*` | `field_detail.py`, from published sizes | Same as the repo |
| `public/3d/path-world.glb`, `ground`, `sky`, `planet`, `cloth`, `worn` | `path_world.py`, `world_textures.py` | Same as the repo |
| `public/3d/mascot.glb`, `public/art/m3d-*.webp` | `mascot.py`, `mascot_kit.py`, modelled after the team's own logo | Same as the repo |
| `public/3d/grain-*.webp`, `studio.hdr` | `grain.py`, `light_room.py` | Same as the repo |
| `public/art/home-hero*`, `stop-*`, `top-*` | `path_stills.py`, `field_detail.py`, `robot_club.py`, `robot_tank.py` | Same as the repo |
| `public/art/logo-head-*` | `logo.py` | Same as the repo |

Not loaded by any page now, and kept as the team's earlier art: `mascot-*`, `badge-*`, `element-*`,
`robot-mecanum*`, `robot-tank.webp`, `logo.png` in `public/art`.
