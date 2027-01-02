# Assets pipeline: Blender to GLB

Sources live in `assets/src/<faction>/`. Exported models are served from `public/models/<faction>/<units|structures>/<id>.glb`. Vite serves `public/` as static files at the site root, so `public/models/meridian/units/harvester.glb` is fetched as `models/meridian/units/harvester.glb`. The GLB loader does not exist yet. Once it lands, a missing GLB for an id will fall back to a procedural placeholder, so assets can be added one at a time.

Values marked "proposed" are starting points chosen by the author, not spec requirements. Confirm or change them when `src/render/models.ts` lands.

## Folder layout

```
assets/
  src/<faction>/<id>*.py  Blender model scripts (or <id>.blend), one model per unit or structure
  src/<faction>/<id>_maps/  baked UV layouts (committed); baked PNGs are regenerated and gitignored
  tools/                  headless Blender kit
  renders/                curated review renders only; the rest is gitignored
  README.md               this file
public/models/<faction>/
  units/<id>.glb          exported unit models
  structures/<id>.glb     exported structure models
```

## Naming convention

The GLB file name is the definition id in lowercase kebab-case, under the owning faction, because common ids such as the harvester exist for every faction with a different skin: `public/models/meridian/units/harvester.glb`. Variants of one model add a suffix: `harvester-wear60.glb`, `harvester-wear25.glb`, `harvester-wreck.glb` (`harvester.glb` is the wear 100 state; 60 and 25 are damaged, 0 is the wreck). The mapping from a def id and faction to a path, and the load of these files, are not implemented yet.

## Blender export settings

Export with File, Export, glTF 2.0 (`.glb`):

- Format: glTF Binary (`.glb`).
- Axes: `+Y Up` enabled. Decided: model facing `+Y` in Blender (the camera for the front view sits at +Y) so the unit faces forward in game.
- Scale: proposed 1 Blender unit equals 1 game tile. Apply all transforms (Ctrl+A, All Transforms) with scale 1.0, origin at the base centre.
- Modifiers: enable Apply Modifiers.
- Textures: embedded in the GLB. One material per model. Simple models use one small texture (512 px or less); baked models carry three 512 px maps on one UV atlas: base colour, tangent normal and ORM.
- Exclude cameras and lights. Include only the mesh.
- Animation: infantry use baked vertex animation (constitution Principle VII). Do not export armatures or skeletal rigs for per-unit use.

## Animation sidecars

Motion is never in the GLB. The exporter runs with `export_animations=False`, and the game plays baked vertex animation (constitution Principle VII), so a loader applies a sidecar `<id>-anim.json` to the node poses stored in the GLB and bakes one vertex buffer per frame. One sidecar loader serves every animated model. The trade-off is that Babylon's native AnimationGroup playback and blending are not used. Keyed glTF animation would need the exporter changed and a second loader path. Both formats use the same space: node-local deltas in glTF axes, rotation (x, y, z, w) is the node rotation times the delta, translation is the delta turned by the node rotation and added to the node translation. Pivots sit on the joints or the part centres. Frame 0 is the GLB pose. The JSON layout is what `pnpm exec prettier --check` accepts (`assets/tools/clip_json.py`).

| Format id                 | Files                                                                                                                                                                                                | Top-level sections                                                                                                      |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `sandsworn-figure-clip/1` | `public/models/meridian/units/<id>-anim.json`, `public/models/tessarine/units/infantry-anim.json` and `public/models/tessarine/units/gale-marksman-anim.json` (`assets/src/meridian/figure_clip.py`) | `walk` (8 frames, looping) and `fire`, with `rotation` and `translation` channels                                       |
| `sandsworn-prop-clip/1`   | `public/models/world/props/<id>-anim.json` (`assets/src/world/boulder_clip.py`)                                                                                                                      | `clips.<name>`, a one-shot clip with `frames`, `times`, `duration`, `loop`, `beats`, `rotation`, `translation`, `scale` |

A reader must check `format` before reading a section: a prop clip has no `walk` or `fire`. Prop clip fields: `times` are render seconds of each frame, ascending from 0 and not evenly spaced. A loader interpolates between frames, holds the last frame and removes the prop at `duration`. `rotation`, `translation` and `scale` map each node name to one entry per frame (`scale` is uniform x y z and multiplies the node scale about the node origin). `beats` names the time ranges of the art bible section that describes the motion.

## Polygon budget

The game must hold 60 fps with 300 units on screen on a mid-range laptop (FR-030). Proposed budget: about 1,500 triangles per unit and 5,000 per structure, with one material each so instancing works. Check counts in Blender statistics or MeshLab before export, and decimate if over budget.

## Fallback rule

Planned: a missing or unloadable GLB is never an error. The renderer falls back to the procedural placeholder for that id. The GLB loader (`src/render/models.ts`) and the placeholder meshes are not yet implemented.

## Licence note

Only original work or assets under a licence that permits redistribution may be committed. Do not import, trace or adapt models, textures or audio from existing games, films or books (constitution Principle I, FR-023). Record the author and licence of any third-party asset next to its source file.

## Tooling

Headless Blender scripts live in `assets/tools/` and run inside `nix-shell`. One command builds a model script (or `.blend`), checks the budget, exports the GLB and renders previews:

```
assets/tools/run.sh assets/tools/example_crate.py structure-small /tmp/out
assets/tools/run.sh <model.py|model.blend> <size_class> <outdir> [--engine cycles] [--samples N] [--turntable FRAMES] [--no-figure]
```

Size classes: infantry, light-vehicle, heavy-vehicle, flier, prop-1x1, structure-small, structure-medium, structure-large, wyrm (budgets in `export_glb.py`). Outputs: `<id>.glb`, `contact_sheet.png` (front, side, rear, 3/4), `rts.png` and `rts_far.png` (game camera at 1080p pixel density, default and maximum zoom) and optional `turntable_NNN.png`. A model script only builds meshes with one material, base centred at the origin, front facing +Y. `scene_kit.py` sets the metres per tile for each size class in `SIZE_CLASSES` (heavy-vehicle 5.0, default 2.0) and scales the 1.8 m reference figure to match.

Every Blender command must pass `--python-exit-code 1` before `--python`: Blender exits 0 when a script raises, so a crashed check or bake would otherwise look like a pass. `run.sh` and `check_determinism.sh` pass it; `check_determinism.sh` also fails when a run's corner json or `CORNERS` line is missing or disagrees. `assets/tools/tests/test_blender_scripts.sh` runs real Blender to prove each wrapper fails on a crashing script.

Wreck exemption: the export gate rejects dimensions below 0.95 times the class lower bound. With `SANDSWORN_WEAR` equal to 0 after `int()` (the wreck state, parsed as the model scripts do) only the lower height bound is skipped, so a slumped or kneeling figure or a low ruin within the class footprint can export. A figure lying flat (1.8 m is about 0.9 tile at 2 m per tile) is still over the infantry length cap of 0.60 and is rejected. Footprint bounds, upper bounds, triangles, one material and base at z=0 still apply; any other wear value keeps the full envelope. `docs/art-bible/00` needs a one-line addendum for this (tracked in a separate docs issue).

### blender-mcp

`blender-mcp` (from `shell.nix`) runs Blender with the MCP add-on on a virtual display. `blender-mcp install` installs the pinned add-on (`mcp-for-blender@2.7.0`, downloaded from PyPI) into the user config of the Blender in the shell; `start` fails and points to it when the add-on is missing. `start | stop | status | log` use `SANDSWORN_MCP_PORT` (default 9876); pid and log files are kept per port, so instances on different ports are independent.

## High-poly bake pipeline (harvester is the first model)

Models that need baked detail keep a geometry module that builds both a high poly and the game low poly from the same forms, a bake script (Cycles CPU, headless) that writes `base`, `normal` and `orm` PNGs per wear state, and a model entry that `export_glb.py` and `run.sh` consume. See `docs/art-bible/20-model-recipe.md` and `assets/src/meridian/harvester_*.py`. The GLB carries three 512 px textures on one UV atlas (base colour, tangent normal, ORM), `COLOR_0` (R TEAM, G wear) and named part nodes plus effect-anchor empties. `export_glb.py` exports empties and only the active vertex colour (`export_all_vertex_colors=False`).

Bake first, once per wear state (the baked PNGs are gitignored; a fresh checkout has none):

```
nix-shell --run "blender -b --factory-startup --python-exit-code 1 --python assets/src/meridian/harvester_bake.py -- <wear> [samples]"
```

The bake applies the committed `harvester_maps/wear<N>_uv.npy` only when its stored per-loop vertex positions match the built mesh, and writes a new file (printing `UV_REGENERATED`, to be committed with the rebake) only when it does not, so a normal rebake leaves tracked files unchanged. `assets/tools/check_determinism.sh` and `assets/tools/compare_glb.py` verify that a rebuild matches (see `docs/art-bible/20-model-recipe.md` section 3b). Export stops with a non-zero exit and prints the bake command when a `wear<N>_{base,normal,orm}.png` is missing.

Then export one wear state: `SANDSWORN_SIZE_CLASS=heavy-vehicle SANDSWORN_WEAR=60 nix-shell --run "blender -b --factory-startup --python-exit-code 1 --python assets/tools/export_glb.py -- assets/src/meridian/harvester.py heavy-vehicle <out.glb>"` (wear 100, 60, 25, 0 for wreck). `run.sh` also works but its EEVEE preview would overwrite the Cycles renders in the same folder.
