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
| `glint_world.py`                | Composes fields on sand: per-tile layouts, partition weights of the stages and sand, field edge, leeward lip |
| `glint_grids.py`                | Tile grids of the field renders and composite checks: stage panel, lip grid, RTS preview field               |
| `glint_render.py`               | Glint sheet, tiling proof, stage fields on sand, lip grid, RTS preview                                       |
| `check_glint.py`                | Glint checks and selftest                                                                                    |
| `check_stages.py`               | Stage composites over 8 by 8 tiles (luma cap, cold sparks, stage hex means, visible sparkle) and spark sites |
| `check_field.py`                | Per-tile cover bounds per stage over 24 by 24 tiles                                                          |
| `check_composite.py`            | Composed field: weights are a partition, value floor, lip side, area, strength by stage and none on spent    |
| `check_composite_variants.py`   | Selftest breakages of the field compositing                                                                  |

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
5. `world_noise(x, y, seed, octaves)` is value noise at the `(frequency, weight)` octaves on a uint32 lattice hash, smoothstep interpolation, contrast 2.2 around 0.5, clamped; each octave uses `seed + octave index`. `OCTAVES` (0.5, 0.55), (1, 0.3), (2, 0.15) for the wear fields; `SHAPE_OCTAVES` (3, 0.5), (6, 0.33), (12, 0.17); `WARP_OCTAVES` (3, 0.6), (6, 0.4). The hash and constants are in `glint_shader.py`.

Stage blend and field edge, a partition by construction (`glint_world.stage_weights`). The CPU bakes, per stage, the tile indicator blurred by a Gaussian of 26 px (0.2 tile) as `blur[k]`. The fragment computes `total = sum(blur)`, `warp = 0.4 * (world_noise(p, 1505, WARP_OCTAVES) - 0.5)` and `presence = smoothstep(0.25, 0.75, total + warp)`. Stage weight `w[k] = presence * blur[k] / max(total, 0.05)` and bare sand `w[sand] = max(1 - sum(w[k]), 0)`. The warp is at least -0.2, so `presence` is 0 whenever `total` is under 0.05 and the division is never 0/0; `presence` is at most 1 and the shares total at most 1, so the weights are never negative and always total 1, and the ground is a convex mix of sand and the per-stage results, which cannot go darker than its darkest part (`check_composite.py` checks the partition and the 0.15 value floor over the preview and lip grids).

Leeward lip. It belongs to the whole field (art bible 1.4), not to shards. The footprint is where the crust weights (full, medium, thin) sum to at least 0.5, holes included. `strength = footprint * (w[full] * 1 + w[medium] * 0.73 + w[thin] * 0.4)` (the crust share of each stage, measured 1, 0.72 and 0.40 in the composites). `lip = clamp(max over the 10 px to the west of strength) * (1 - footprint) * (1 - w[spent])`, painted as `LEEWARD_LIP` at `0.55 * lip`, darkened by 0.8, over the ground. So the lip is a band of at most 10 px (0.08 tile) east of the footprint, on sand only, as strong as the stage under the footprint, and zero on spent ground. `check_composite.py` requires every lip pixel to have footprint within 10 px to its west (plain rolls, so a lip smeared west or south fails), the lip area within 0.6 to 1.6 of the east edge times 10 px, the lip strength of medium and thin against full within 0.12 of 0.73 and 0.4, and no lip on spent ground.

How the lip reaches the fragment. A fragment cannot read its neighbours' varyings and a per-vertex value cannot hold a 10 px band, so the blurs are a CPU-baked RGBA8 texture over the map (channels full, medium, thin, spent), one texel per 1/16 tile, sampled bilinearly. The fragment evaluates `strength` at `p - (k / 128, 0)` for `k = 0..10` (11 taps, one per reference pixel, each taking the weights of that sample position with its own warp) and takes the maximum. The reference is the numpy at 128 px per tile, which is normative; the 1/16 tile texel is 3 texels per blur sigma, so the band is reproduced within a texel.

Normative constants and code. The loader reproduces `glint_shader.py`, `glint_world.py` (`stage_weights`, `field_footprint`, `field_lip`, `field_ground`) and `glint_art.shoulder` exactly; the numbers that only exist there are: wear strength 0.8 (medium, path level 0.5, width `PATH_WIDTH` 0.02) and 0.9 (thin, levels 0.5 and 0.4, width 1.4 * `PATH_WIDTH`), spent wear `max(0.35 * smoothstep(0.4, 0.62, stain), 0.6 * path strength at 0.5 and 0.4)`, wear darkening 0.22 and spent stain blend 0.55, `COVER_SOFT` 0.06, `glint_art.shoulder` start 0.7 with `tanh` roll to 0.985 of the peak luma, `EDGE_BLUR_PX` 26, `EDGE_WARP` 0.4, `LIP_SHARE` 0.55, `LIP_DARKENING` 0.8, `LIP_LENGTH_PX` 10.

Stage colour is the vertex colour (`palette.STAGE_TINTS`): the albedo luma over its mean (the encoded luma mean of `glint.png` at 128 px per tile is 0.4518, a constant the loader may hard-code) carries the relief and the stage hex carries the hue, rolled through the albedo luma shoulder so the cap holds after tinting. `check_stages.py` builds the composites over 8 by 8 tiles and requires the luma cap on fully covered pixels, cold sparks in the full, medium and thin composites, the covered-area mean within 4 levels of each stage hex, a mean saturation that falls by 0.03 per stage, the visible sparkle shares, and every spark site of every mask on a spark disc and a crystal.

Palette: tile base `#DF8020`, crust `#B87A32`, body `#E3A24A`, shadow `#5A3A1C` are present in the albedo and checked by pixel share. Spark cream `#F4DFA8` and cold tint `#BFE6E8` are drawn only as spark discs and scaled to the luma cap (10 percent under the brightest sand highlight, pan `#F0DEB8`), keeping hue; cold sparks are 1 in 10 of the sparks. The leeward lip is the dark band east of every crack in the albedo, and `glint_world.py` adds a thin lip east of the whole crust field; spent tiles have none. The crust grain also varies the seam width and depth, and crystals carry facet noise so no cell reads as a smooth dome. The 128 px normal has its own rosettes and does not line up with the albedo's. The stage-composite mean of the full stage is the tile base hex.

Memory (MiB, mips included): terrain and glint set 20.17 RGBA8, 5.04 BC7; with the chasm textures 5.5 reserves, 23.17 RGBA8 and 5.79 BC7 against the 12 MiB budget, so the loader must GPU-compress. Disk 4.29 MiB.

## Determinism

Byte identity holds per environment. The reference environment is Blender 5.2.3 with numpy 2.5.4. The random numbers are PCG64 (`default_rng`), which is stable, but `np.fft` and SIMD `tanh` and `exp` can differ by one ULP across numpy versions or CPUs, and `shell.nix` uses an unpinned `<nixpkgs>`, so a rounding flip can break the comparison with the committed PNGs on another machine. Pinning nixpkgs is a separate issue.
