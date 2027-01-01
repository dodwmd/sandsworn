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
| `glint_stages.py`               | Four depletion stage masks: per-texel detail only                                                            |
| `glint_shader.py`               | Numpy reference of the shader: world noise, crust cover, wear, tint, sparks (the loader implements this)     |
| `glint_normal.py`               | 128 px rosette normal                                                                                        |
| `glint_bake.py`                 | Writes `glint`, `glint-normal`, `glint-mask-<stage>`                                                         |
| `glint_world.py`                | Composes one stage over sand: per-tile layouts and the reference shader per tile                             |
| `glint_render.py`               | Glint sheet, tiling proof, the four stages on sand                                                           |
| `check_glint.py`                | Glint checks and selftest                                                                                    |
| `check_stages.py`               | Stage composites over 8 by 8 tiles (luma cap, cold sparks, stage hex means, visible sparkle) and spark sites |
| `check_field.py`                | Per-tile cover bounds per stage over 24 by 24 tiles                                                          |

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

Files: `glint.png` (1024 px, 2 by 2 tiles), `glint-normal.png` (128 px, one repeat per tile, OpenGL green up) and `glint-mask-{full,medium,thin,spent}.png` (256 px RGBA, 2 by 2 tiles, sampled with a plain repeat; the four 128 px quadrants are four different tile layouts, so adjacent tiles never share one). Art bible 5.4 does not fix the channel use; it is:

| Channel | Meaning                                                                                                                                    |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| R       | crystal height as a fraction of the full 0.12 tile, before the shader multiplies it by the crust cover                                     |
| G       | crust threshold: the texel's rank in the crust grain, 0 where crust holds longest; 0 in full and spent                                     |
| B       | scuff grain, multiplied by the world wear paths and stain; 0 in full                                                                       |
| A       | spark sites as 2 by 2 blocks: 255 warm, 128 cold, 0 none; 100, 70, 48 and 0 percent of the sites by stage, medium and thin on the lowest G |

No tile repeat and a bounded cover per stage (art bible 1.4, 1.5 and 5.1). A mask repeats every 2 tiles, so nothing large lives in it. Each tile gets a cover share from a tile hash, bounded by construction around the stage share, and a world-space shape noise moves only where the crust stands inside the tile; the mask keeps per-texel detail. The tile-hash variants of 1.4 are the four quadrants, picked by tile parity, which is the plain UV repeat, so no seamless-join rule is needed. The loader (#416) must do per fragment, with `p` the world position in tiles and `stage` the tile stage (this is `glint_shader.py`, which the renders and `check_stages.py` and `check_field.py` use, and it is normative together with `glint_art.shoulder` and the constants in both):

1. `level = share + swing * (lattice(floor(p), 1501) - 0.5)`, with `(share, swing, mix)` per stage from `STAGE_COVER` (full 1.0, 0, 0; medium 0.63, 0.12, 0.5; thin 0.45, 0.2, 0.5; spent -1.0, 0, 0). The mask G is a rank, so it is uniform and the tile keeps about its share whatever the noise does. Measured over 24 by 24 tiles, the per-tile cover (p5 to p95) is medium 0.57 to 0.87 and thin 0.20 to 0.63, and full is 1.
2. `threshold = (1 - mix) * G + mix * world_noise(p, 1504, SHAPE_OCTAVES)`; `cover = smoothstep(threshold - 0.06, threshold + 0.06, level)`. Ground colour is `mix(sand, tinted, cover)`; crystal height is `R * cover`.
3. `wear = B * stage_wear(world_noise(p, 1502), world_noise(p, 1503))`: contour lines of the path field at 0.5 (and 0.4 for thin and spent) and, for spent, the stain blotches of the third field. Wear darkens covered crust by 0.22, and on spent blends the spent hex at 0.55.
4. Sparkle is `(A > 0) * cover`, coloured the capped cream (A = 255) or capped cold tint (A = 128), never the stage hex. The medium and thin sites sit on the texels of lowest G, so the cover removes few of them: the visible sparkle measured in the composite is 0.57 of full for medium and 0.24 for thin (art bible 1.5: thin 0.25).
5. `world_noise(x, y, seed, octaves)` is value noise at the `(frequency, weight)` octaves on a uint32 lattice hash, smoothstep interpolation, contrast 2.2 around 0.5, clamped; each octave uses `seed + octave index`. `OCTAVES` (0.5, 0.55), (1, 0.3), (2, 0.15) for the wear fields; `SHAPE_OCTAVES` (3, 0.5), (6, 0.33), (12, 0.17). The hash and constants are in `glint_shader.py`.

Blending stages into a field (weights, edge and leeward lip of the field) is not part of this set; it follows in the field compositing change.

Stage colour is the vertex colour (`palette.STAGE_TINTS`): the albedo luma over its mean (the encoded luma mean of `glint.png` at 128 px per tile is 0.4518, a constant the loader may hard-code) carries the relief and the stage hex carries the hue, rolled through the albedo luma shoulder so the cap holds after tinting. `check_stages.py` builds the composites over 8 by 8 tiles and requires the luma cap on fully covered pixels, cold sparks in the full, medium and thin composites, the covered-area mean within 4 levels of each stage hex, a mean saturation that falls by 0.03 per stage, the visible sparkle shares, and every spark site of every mask on a spark disc and a crystal.

Palette: tile base `#DF8020`, crust `#B87A32`, body `#E3A24A`, shadow `#5A3A1C` are present in the albedo and checked by pixel share. Spark cream `#F4DFA8` and cold tint `#BFE6E8` are drawn only as spark discs and scaled to the luma cap (10 percent under the brightest sand highlight, pan `#F0DEB8`), keeping hue; cold sparks are 1 in 10 of the sparks. The leeward lip is the dark band east of every crack in the albedo. The crust grain also varies the seam width and depth, and crystals carry facet noise so no cell reads as a smooth dome. The 128 px normal has its own rosettes and does not line up with the albedo's. The stage-composite mean of the full stage is the tile base hex.

Memory (MiB, mips included): terrain and glint set 20.17 RGBA8, 5.04 BC7; with the chasm textures 5.5 reserves, 23.17 RGBA8 and 5.79 BC7 against the 12 MiB budget, so the loader must GPU-compress. Disk 4.29 MiB.

## Chasm (art bible 1b, 5.7)

Textures (tone only, numpy, seamless) go to `public/textures/terrain/`; the 17 nodes (15 pieces and 2 mirrored) are one GLB at `public/models/world/terrain/chasm.glb` (not under a faction: the chasm is terrain). `assets/README.md` still lists only faction folders and needs a one-line follow-up for `public/models/world/`.

| Module                                                                                       | Role                                                                                                                                                                     |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `chasm_keys.py`                                                                              | Tile key (8-neighbour mask plus side variants), the 1b.5 row table, rotation and mirror                                                                                  |
| `chasm_arms.py`, `chasm_valley.py`, `chasm_shape.py`, `chasm_mesh.py`, `chasm_tri.py`        | Wall chains, lip, ground, floor and ear clipping for the 15 pieces and 2 mirrored nodes (`chasm_pieces.py`); `chasm_instance.py` and `chasm_assemble.py` place the nodes |
| `chasm_glb.py`, `chasm_build.py`                                                             | Byte-reproducible GLB writer and reader, no Blender                                                                                                                      |
| `chasm_tex.py`, `chasm_field.py`, `chasm_depth.py`, `chasm_bake.py`                          | Floor, wall and depth mask; periodic Voronoi (no 4D ghost arcs), grade and value floor from `bake.py`                                                                    |
| `check_chasm_keys.py`                                                                        | Enumerates the reachable keys: 446 keys, row counts of 1b.5                                                                                                              |
| `check_chasm_edges.py`                                                                       | Export gate per piece; every side-by-side key pair in every hash variant must have equal edge profiles                                                                   |
| `check_chasm_glb.py`, `check_chasm_maps.py`, `check_chasm_sampling.py`, `check_chasm_tex.py` | GLB gate read back from the file; review maps assemble from the GLB nodes; shared-edge sampling; texture checks and `--selftest`                                         |
| `check_chasm_determinism.sh`, `chasm_render.py`                                              | Two clean builds must be identical; curated renders                                                                                                                      |

```
python3 assets/src/terrain/check_chasm_keys.py && python3 assets/src/terrain/check_chasm_edges.py
python3 assets/src/terrain/chasm_build.py && python3 assets/src/terrain/check_chasm_glb.py && python3 assets/src/terrain/check_chasm_maps.py && python3 assets/src/terrain/check_chasm_sampling.py
nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/chasm_bake.py -- public/textures/terrain"
nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/check_chasm_tex.py -- public/textures/terrain"
nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/check_chasm_tex.py -- --selftest public/textures/terrain"
assets/src/terrain/check_chasm_determinism.sh
nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/chasm_render.py -- public/textures/terrain public/models/world/terrain/chasm.glb assets/renders/terrain 32"
```

Piece contract. Tile units, x east, y north, z up, origin at the tile centre, ground at z 0, rim 0.03 proud, valley floor at -0.5, crack floor at -0.8 (glTF Y up: stored as x, z, -y). Each piece covers the whole tile: ground faces (outside the lip), a sloped 0.05 lip, vertical walls and the floor, at most 80 triangles. The GLB has 17 nodes: the 15 pieces plus the mirrored V7a and V7b, 1,012 of 1,200 triangles. The opening is exactly 0.5 wide and centred at every edge shared with a crack; a valley shoulder (0.05 ground plus 0.05 lip, wall line 0.1 in) is the same on both tiles at every valley edge; where a crack meets a valley the floor ramps from -0.5 to -0.8 in the last 0.05 so the floors meet flush. Of the opening range of 1b.2 (0.3 to 1.0) the pieces use 0.3 to 0.84 inside the tile, so the 0.05 lip stays inside the tile (deviation from the doc).

Placement contract. A node is only rotated, never mirrored or scaled: rotation is `r` quarter turns counter-clockwise seen from above, which is +angle about glTF +Y (x east, y north, glTF z = -y), about the node origin, then the node moves to the tile centre. The key table of 1b.5 says "mirror" for V7a and V7b; it means a mirror in x before the rotation, and that is already baked into `valley_edge_inner_corner_mirrored` and `valley_edge_mouth_mirrored` (winding reversed), so a loader has no negative scale and no culling case. Authored orientation at rotation 0:

| Node                                    | Authored orientation                                                                   |
| --------------------------------------- | -------------------------------------------------------------------------------------- |
| `crack_isolated`, `crack_cross`         | none (symmetric)                                                                       |
| `crack_end_cap`                         | the arm opens east (+x), the closed end is west                                        |
| `crack_straight_a`, `_b`                | runs east to west                                                                      |
| `crack_corner`                          | arms east and north                                                                    |
| `crack_t`                               | arms east, north and west, closed side south                                           |
| `valley_interior`                       | floor only                                                                             |
| `valley_edge_a`, `_b`                   | open (ground) side south, chasm east, north and west                                   |
| `valley_edge_inner_corner`, `_mirrored` | open side south; the concave corner is at the north-east (north-west when mirrored)    |
| `valley_edge_mouth`, `_mirrored`        | as above, and the crack mouth beside the corner, on the east side (west when mirrored) |
| `valley_outer_corner`                   | chasm east and north, ground west and south                                            |
| `valley_inner_corner`                   | the concave wall wraps the north-east diagonal                                         |
| `valley_crack_mouth`                    | the crack mouth opens east                                                             |

Shader contract (GLB material extras). Attributes: `POSITION`, `NORMAL`, `TEXCOORD_0` and `COLOR_0`, and the renderer reads every one. `TEXCOORD_0` is the wall coordinate: u once per tile along the run, v from the lip so strata line up. `COLOR_0` r is 1 on wall and lip, g is baked AO, b is 1 on ground faces. The file has no ground coordinate, because a shared instanced mesh cannot store a world-dependent one and a rotated node would keep a stale authored value. The ground faces, the floor and the depth mask are sampled at the world position: u = x / 4, v = y / 4 (x east, y north, v up the image, wrapped), which makes the 4 by 4 tile repeat seamless across any placement. Ground kind: a `~` tile has no ground family of its own, so ground faces take the splat of the neighbour families (3.6), which also covers the deferred sand drift. The review renders use a placeholder: each ground face takes the kind of the nearest non-chasm neighbour tile (sides before diagonals), and the flat tiles keep their own. The review renders place the GLB nodes as above (`chasm_assemble.py`), and the Blender material reads the world position and names the wall layer `TEXCOORD_0`.

Depth channels (`chasm-depth.png`): R shades the crack floor. G (crack width) and B (rim wear) are baked for the backlog and are spare: no shader reads them. A is 255. Floor rules: a floor deeper than 0.65 tile is a crack floor. The composed crack floor is defined once, in `chasm_crack_floor.py`, and the GLB extras, the texture check and the Blender preview use it: `c = floor x crackFloorFactor x depth.r; crack floor = c x max(1, valueFloorLinear / max(c.r, c.g, c.b))`, with `crackFloorFactor` 0.29 (17.5 percent of rock before the clamp) and `valueFloorLinear` 0.0197 (sRGB V 0.15). The clamp is on the HSV value (the largest channel) and scales all three channels, so the warm brown hue and the relief survive: every texel keeps V >= 0.15, 16.2 percent of texels are raised, 17.9 percent of rock after. A clamp per channel would grey the floor (saturation 0.42 to 0.10) and `check_chasm_tex.py` fails it (it checks the hue turn, the saturation lost and the luminance variation kept, and its selftest carries the per-channel clamp). The valley floor is the floor map unchanged (72.8 percent of rock, doc 72): depth R does not multiply it. Crack floors are never AO-darkened. The light is the world sun only. The three maps are shared files, not embedded in the GLB, and add 1.75 MiB raw (5.5 counts 1.75), 3.00 MiB as RGBA8 with mips, 0.75 MiB as BC7; the shared pit normal is reused.

Checks for this contract: `check_chasm_sampling.py` assembles the review maps from the GLB nodes and fails when two faces meeting on an edge sample different texels (it demonstrates the contract rather than testing the artefact, since the placed coordinate is derived from the placed position, and fails when it cannot see a loader that keeps an authored ground coordinate; the tests of the file are the edge, winding and attribute checks); `chasm_gate.py` fails when a wall's winding does not face the opening, and `check_chasm_glb.py` also compares every stored normal with its winding and reverses the walls of a copy to prove it notices; `check_chasm_tex.py` composes the crack floor per texel.

Deviations from 1b.4 and 1b.6, not built: the 0.03 overhanging (undercut) lip, because the export gate allows no downward face; the sand drift that spills over the lip (6 to 10 percent of the tile); the rough broken lip with a pebble fringe beside rock. In the pieces the ground faces only switch texture (sand or rock), and the lip is the same sloped strip everywhere. The pebble spill at the wall foot is in the wall texture only. Tracked in backlog issue #490.

## Preview sheets (issue 425)

One curated, deterministic set of renders of the whole terrain set composed as a level, in `assets/renders/terrain/`. Every asset is a committed one: the textures in `public/textures/terrain/`, `chasm.glb`, the three boulder GLBs and the destruction clip JSON.

| Sheet                   | Content                                                                                                                                                                                                                                                                       | Proves                                                                                                                                                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `preview_overview.png`  | The 24 by 24 tile patch at the RTS camera (30 degrees, 40 px per tile, in the game's 27 to 58 range); under it the boulder strip: intact, cracked, destruction clip at 0.0, 0.3, 0.5, 1.0 and 1.8 s, flat rock; under that the unit-size markers, squares of 12, 24 and 40 px | The set reads as one world at the design zoom, flat tiles and chasm ground faces of one family match, the chasm pieces assemble without seams, the boulder states and the clip end on flat rock; the markers give the px scale of every unit |
| `preview_azimuths.png`  | 2 by 2 at azimuths 0, 90, 180 and 270                                                                                                                                                                                                                                         | No seam, no inverted wall and no lighting break from any side; the crack ring hides boulders only partly from azimuth 270                                                                                                                    |
| `preview_rts_far.png`   | The same level at the far zoom, 27 px per tile                                                                                                                                                                                                                                | Readability at the far zoom: crack and valley read, glint stages read as bands; fails for boulders (see below)                                                                                                                               |
| `preview_rts_12px.png`  | The patch at 12 px per tile, 640 by 360 px: the smallest unit size of the markers                                                                                                                                                                                             | The crack and the valley read as a depression at 12 px units (the crack floor is near black, V 0.15 or more, and darker than rock)                                                                                                           |
| `preview_materials.png` | Every ground material, 4 by 4 tiles, with the palette hexes and the measured mean as swatches; glint as the four stage composites                                                                                                                                             | Each texture's measured mean sits on its palette hexes (chapter 01 palette pass); not a contrast check between families                                                                                                                      |

### Pass and fail against the chapter 01 palette and contrast rules

Pass: warm sand, dark neutral rock, amber glint and brown chasm read as one world; slab is the cool grey `#9FA7AF` by the hue table (a built pad, by design); spent glint reads as sand (amber to tan to sand, by design); the crack floor (`#27221D`) and the valley floor (`#584A38`) keep the value floor of 0.15 and read as depressions at 12, 27 and 40 px, with no seams between chasm ground faces and flat tiles of one family.

Fail, each for its own backlog issue, none fixed here: boulders have nearly the value of bedrock `#605850`, so at 27 px the three merge into one blob and intact and cracked cannot be told apart (#489); dune is barely distinguishable from open sand (#431); scree reads as dark noise squares, pan and packed sand read as paving, and the polygon cell motif is shared by five materials (#431, #478, #486); bedrock strata read as floorboards (#431); rock against sand is a hard value step until the 3.6 splat is built; the destruction clip starts from five small loose chunks, so the swap from the cracked boulder needs the blast sprite (#489).

### Preview limits

- Ground next to a chasm uses the nearest-neighbour placeholder of `chasm_assemble` for the 3.6 splat, so no transition is shown and a glint or slab tile beside a chasm has no ground kind (the check forbids both).
- Glint is the flat numpy composite of `glint_shader.stage_ground` on a plane: no glint-normal, no crystal height, no sparks.
- The rock pit normal is applied as a world-space normal, not the tangent-space map the game loader will use.
- Boulders are rendered without the vertex-colour multiply: `COLOR_0` is data (R team zone, G wear), so a loader must not tint the albedo by it; a stock glTF importer does and would turn the boulders green.
- The blast sprite, dust and chips of 1c.5 are not in the model and not shown.

| Module                                                                              | Role                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `preview_level.py`                                                                  | Pure python: the patch (sand families, dunes, packed sand, pan, bedrock and scree, a slab pad, a crack, a valley, a crack ring round a glint field), boulder tiles, asset paths, reachability           |
| `preview_glint.py`, `preview_markers.py`                                            | The glint field composed per tile from `glint_shader.stage_ground`: four 2 tile bands, full, medium, thin, spent; the 12, 24 and 40 px markers                                                          |
| `preview_materials.py`, `preview_scene.py`, `preview_sheet.py`, `preview_render.py` | Blender: world-position ground materials, chasm pieces through `chasm_assemble`, GLB boulders, the destruction clip, cameras, the contact sheet, the driver                                             |
| `check_preview.py`                                                                  | Plain python: paths exist, every family and stage present, the chasm assembles, no glint or slab beside the chasm, the chasm pieces meet along every shared edge, boulders seal the field; `--selftest` |
| `check_preview_determinism.sh`                                                      | Two renders must be byte identical; at the committed settings they must also equal the committed sheets                                                                                                 |

```
python3 assets/src/terrain/check_preview.py --selftest
nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/src/terrain/preview_render.py -- assets/renders/terrain 32 100"
assets/src/terrain/check_preview_determinism.sh          # 8 samples, 25 percent, about 25 s
assets/src/terrain/check_preview_determinism.sh 32 100   # the committed settings
```

The chasm pieces are placed with the contract above (rotation only, ground, floor and depth sampled at the world position); flat tiles use the same world sampling, so a flat tile and a chasm ground face of one family match. The boulder GLBs are imported as they are, except that the albedo is not multiplied by `COLOR_0` (the game reads it as team zone and wear, not as a tint). The destruction clip is applied to the chunk nodes from its JSON. The patch is 24 by 24 tiles inside a 128 tile sand apron; the boulders stand on bedrock in the 3 tile gap of the crack ring, so the field is reachable only through them. The blast sprite, dust and chips of 1c.5 are not in the model and not shown.

## Determinism

Byte identity holds per environment. The reference environment is Blender 5.2.3 with numpy 2.5.4. The random numbers are PCG64 (`default_rng`), which is stable, but `np.fft` and SIMD `tanh` and `exp` can differ by one ULP across numpy versions or CPUs, and `shell.nix` uses an unpinned `<nixpkgs>`, so a rounding flip can break the comparison with the committed PNGs on another machine. Pinning nixpkgs is a separate issue.
