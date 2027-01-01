# Terrain textures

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

Rebuild (about 45 s on 6 threads):

```
nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/bake.py -- public/textures/terrain"
nix-shell --run "blender -b --factory-startup --python-exit-code 1 --python assets/src/terrain/check.py -- public/textures/terrain"
nix-shell --run "blender -b --factory-startup --python-exit-code 1 --python assets/src/terrain/check.py -- --selftest public/textures/terrain"
assets/src/terrain/check_determinism.sh
nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/render.py -- public/textures/terrain assets/renders/terrain"
```

Orientation: u is east, v is north. Sand ripple crests run along v (north to south), perpendicular to the west wind. Bedrock strata run along u. The bake sun is south-west at 50 degrees (art bible 6.3), white, so the albedo hex stays the target. The pit normal is OpenGL style (green up), tangent space on a flat plane.

Memory (MiB, mips included): the terrain set is 13.42 MiB as RGBA8 and 3.35 MiB as BC7. With the 5.5 reserves (glint 1024 px, 4 masks 256 px, a second 128 px normal, all counted as RGBA8 before compression) the set is 20.17 MiB uncompressed and 5.04 MiB as BC7, against the 12 MiB budget. The budget only holds with GPU compression, so the loader must compress.

Pit normal: maximum tilt 14.5 degrees, rms 3.7 degrees at mip 0 and 2.6 at mip 2 (4x4 box). One 8-bit level is about 0.45 degrees, so the relief stays above the BC7 error and is visible as soft pitting on rock.
