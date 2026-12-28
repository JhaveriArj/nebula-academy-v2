# Art sources and licenses

Every picture the site loads, where it came from, and its license. Add a row when you add a
picture. "Primitives" means built in Blender from its own cubes, cylinders, spheres and
modifiers by a script in `art/scenes/`: no downloaded models, textures, HDRIs or generated
meshes. How to re-render: `docs/ART_PIPELINE.md`.

| Picture (public/art) | Source | Made with | License |
|---|---|---|---|
| `logo.png` | The mascot as supplied by the team | — | The team's own |
| `mascot-*.webp`, `mascot-*.png` | Resized from `art-source/mascot-4x.png`, which is `logo.png` cropped to the character and scaled to 1108 px wide | — | The team's own |
| `icons/*` | Drawn for this project from the mascot | — | Same as the repo |

## The rebuilt site (2026-12)

All of these are built by scripts in `art/scenes/` from primitives and procedural noise. No downloaded
models, textures or HDRIs, and no AI-generated images. The official field CAD was used to take
measurements only. None of it is here, and the numbers are in `content/season/biobuzz.json`.

| File | Source | License |
|---|---|---|
| `public/3d/robot-hero.*`, `robot-club.*` | `forge.py`, `robot_club.py`. An original design, not a copy of the team's robot | Same as the repo |
| `public/3d/robot-arena.*` | `forge.py`, `robot_club.py`, `robot_arena.py`. Eight original designs from one kit of parts | Same as the repo |
| `public/3d/station.glb`, `station-env.webp`, `hull*.webp` | `station.py`, `build.py`, `station_bake.py`, `station_out.py`. An original station, not a copy of any film or game | Same as the repo |
| `public/3d/space*.webp`, `planet.webp` | `space.py`. A made-up nebula and planet, painted by our own shader. No telescope pictures | Same as the repo |
| `public/3d/fliers.glb`, `bay.glb`, `bay-env.webp` | `station_things.py`. Original drones, rocks, freighter and workshop | Same as the repo |
| `public/3d/robot-tank.*` | `forge.py`, `robot_tank.py` | Same as the repo |
| `public/3d/field-*`, `floor-*`, `balls.*` | `field_detail.py`, from published sizes | Same as the repo |
| `public/3d/ground`, `cloth`, `worn` | `world_textures.py` | Same as the repo |
| `public/3d/mascot.glb`, `public/art/m3d-*.webp` | `mascot.py`, `mascot_kit.py`, modelled after the team's own logo | Same as the repo |
| `public/3d/grain-*.webp`, `studio.hdr` | `grain.py`, `light_room.py` | Same as the repo |
| `public/art/run-*` | Pictures of the site's own 3D, taken by `scripts/posters.mjs` | Same as the repo |
| `public/art/top-*` | `field_detail.py`, `robot_club.py`, `robot_tank.py` | Same as the repo |
| `public/art/logo-head-*` | `logo.py` | Same as the repo |

Not loaded by any page, and kept as the logo as supplied: `public/art/logo.png`.
