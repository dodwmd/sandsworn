# Terrain and glint textures

Procedural, tileable, deterministic ground textures from `docs/art-bible/01-world-layer.md` section 5. Nothing is downloaded or traced: Blender Noise and Voronoi nodes on a 4D torus (periodic in both axes), lit by a Cycles sun on a flat plane, baked to 8-bit PNG.

| Module                          | Role                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `tiling.py`                     | Graph helper: torus Noise, Voronoi, cell edges, profiles, palette ramp (reusable for glint)                  |
| `palette.py`                    | Hex per texture (5.2, 5.3) and sizes                                                                         |
| `sand.py`, `rock.py`, `slab.py` | One family each: height and tone graphs; `rock.py` also holds the pit normal height                          |
| `bake.py`                       | Render, crop the periodic margin, grade the mean to the base hex, lift the 15 percent value floor, write PNG |
| `pngio.py`                      | Deterministic PNG writer and reader                                                                          |
| `check.py`                      | Orchestrates the checks and `--selftest` (breaks copies of real textures on purpose)                         |
| `check_pixels.py`               | Size, seam, half-shifted wrap step, palette, amber (every pixel), value floor, ripple, joint                 |
| `check_normal.py`               | Pit normal: unit length, z, centring, green-up sign, tight seam, relief at mip 2                             |
| `check_memory.py`               | Disk and GPU MiB with glint, 4 masks and a second normal reserved; gates the BC7 total                       |
| `check_determinism.sh`          | Two bakes must be byte identical and match the committed files                                               |
| `render.py`                     | Curated renders: sheet, 3x3 proofs, RTS-camera preview                                                       |
| `glint.py`, `glint_fields.py`   | Glint graphs (rosette blades, hairlines, macro noise) and the Cycles pass that renders them as float fields  |
| `salt_pan.py`, `periodic.py`    | Numpy plate cracks (straight Worley borders, no ghost arcs) and wrap-around helpers                          |
| `glint_art.py`                  | Glint albedo: crust, rosette relief, leeward lip, baked sun and shadow, luma cap                             |
| `glint_sparks.py`               | Poisson spark sites, at most 1 in 8 cold, drawn in the albedo and the mask alpha                             |
| `glint_stages.py`               | Four depletion stage masks and the stage composite                                                           |
| `glint_normal.py`               | 128 px rosette normal                                                                                        |
| `glint_bake.py`                 | Writes `glint`, `glint-normal`, `glint-mask-<stage>`                                                         |
| `glint_world.py`                | Composes fields on sand: per-tile layouts, blended stages and edge, leeward lip                              |
| `glint_render.py`               | Glint sheet, tiling proof, stages on sand, RTS preview                                                       |
| `check_glint.py`                | Glint checks and selftest                                                                                    |

Rebuild (about 45 s for the terrain set and 70 s for glint on 6 threads):

```
nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/bake.py -- public/textures/terrain"
nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/glint_bake.py -- public/textures/terrain"
nix-shell --run "blender -b --factory-startup --python-exit-code 1 --python assets/src/terrain/check.py -- public/textures/terrain"
nix-shell --run "blender -b --factory-startup --python-exit-code 1 --python assets/src/terrain/check.py -- --selftest public/textures/terrain"
assets/src/terrain/check_determinism.sh
nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/render.py -- public/textures/terrain assets/renders/terrain"
nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/glint_render.py -- public/textures/terrain assets/renders/terrain"
```

Orientation: u is east, v is north. Sand ripple crests run along v (north to south), perpendicular to the west wind. Bedrock strata run along u. The bake sun is south-west at 50 degrees (art bible 6.3), white, so the albedo hex stays the target. The pit normal is OpenGL style (green up), tangent space on a flat plane.

Memory (MiB, mips included): the terrain set is 13.42 MiB as RGBA8 and 3.35 MiB as BC7. With the 5.5 reserves (glint 1024 px, 4 masks 256 px, a second 128 px normal, all counted as RGBA8 before compression) the set is 20.17 MiB uncompressed and 5.04 MiB as BC7, against the 12 MiB budget. The budget only holds with GPU compression, so the loader must compress.

Pit normal: maximum tilt 14.5 degrees, rms 3.7 degrees at mip 0 and 2.6 at mip 2 (4x4 box). One 8-bit level is about 0.45 degrees, so the relief stays above the BC7 error and is visible as soft pitting on rock.

## Glint

Files: `glint.png` (1024 px, 2 by 2 tiles), `glint-normal.png` (128 px, one repeat per tile, OpenGL green up) and `glint-mask-{full,medium,thin,spent}.png` (256 px RGBA, 2 by 2 tiles; the four 128 px quadrants are four tile layouts, picked by tile coordinate parity so neighbours differ). Art bible 5.4 does not fix the channel use; it is:

| Channel | Meaning                                                                                                   |
| ------- | --------------------------------------------------------------------------------------------------------- |
| R       | crystal height as a fraction of the full 0.12 tile (full, half and rubble, scattered shards, none)        |
| G       | crust footprint: 1 where salt-pan crust covers the sand                                                   |
| B       | wear: harvester scuffs, and the faint stain and tracks of a spent tile                                    |
| A       | spark sites as 2 by 2 blocks: 255 warm, 128 cold, 0 none; 100, 60, 25 and 0 percent of the sites by stage |

Stage colour is the vertex colour (`palette.STAGE_TINTS`): the albedo luma carries the relief and the stage hex carries the hue, so amber (full) goes to dark amber (medium) to tan on sand (thin) to stained sand (spent). `check_glint.py` requires the composite mean saturation to fall by at least 0.03 per stage.

Palette: tile base `#DF8020`, crust `#B87A32`, body `#E3A24A`, shadow `#5A3A1C` are present in the albedo and checked by pixel share. Spark cream `#F4DFA8` and cold tint `#BFE6E8` are drawn only as spark discs and scaled to the luma cap (10 percent under the brightest sand highlight, pan `#F0DEB8`), keeping hue; cold sparks are 1 in 10 of the sparks. The leeward lip is the dark band east of every crack in the albedo, and `glint_world.py` adds the same lip east of a field edge. The stage-composite mean of the full stage is the tile base hex.

Memory (MiB, mips included): terrain and glint set 20.17 RGBA8, 5.04 BC7; with the chasm textures 5.5 reserves, 23.17 RGBA8 and 5.79 BC7 against the 12 MiB budget, so the loader must GPU-compress. Disk 4.06 MiB.
