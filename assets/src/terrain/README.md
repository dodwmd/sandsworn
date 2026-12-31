# Terrain textures

Procedural, tileable, deterministic ground textures from `docs/art-bible/01-world-layer.md` section 5. Nothing is downloaded or traced: Blender Noise and Voronoi nodes on a 4D torus (periodic in both axes), lit by a Cycles sun on a flat plane, baked to 8-bit PNG.

| Module                          | Role                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------- |
| `tiling.py`                     | Graph helper: torus Noise, Voronoi, cell edges, profiles, palette ramp (reusable for glint) |
| `palette.py`                    | Hex per texture (5.2, 5.3) and sizes                                                        |
| `sand.py`, `rock.py`, `slab.py` | One family each: height and tone graphs; `rock.py` also holds the pit normal height         |
| `bake.py`                       | Render, crop the periodic margin, grade the mean to the base hex, write PNG                 |
| `pngio.py`                      | Deterministic PNG writer and reader                                                         |
| `check.py`                      | Size, seam, 3x3 tiling, palette, amber, ripple, joint, memory checks and `--selftest`       |
| `check_determinism.sh`          | Two bakes must be byte identical and match the committed files                              |
| `render.py`                     | Curated renders: sheet, 3x3 proofs, RTS-camera preview                                      |

Rebuild (about 45 s on 6 threads):

```
nix-shell --run "blender -b --factory-startup --threads 6 --python assets/src/terrain/bake.py -- public/textures/terrain"
nix-shell --run "blender -b --factory-startup --python assets/src/terrain/check.py -- public/textures/terrain"
nix-shell --run "blender -b --factory-startup --python assets/src/terrain/check.py -- --selftest public/textures/terrain"
assets/src/terrain/check_determinism.sh
nix-shell --run "blender -b --factory-startup --threads 6 --python assets/src/terrain/render.py -- public/textures/terrain assets/renders/terrain"
```

Orientation: u is east, v is north. Sand ripple crests run along v (north to south), perpendicular to the west wind. Bedrock strata run along u. The bake sun is south-west at 50 degrees (art bible 6.3), white, so the albedo hex stays the target. The pit normal is OpenGL style (green up), tangent space on a flat plane.
