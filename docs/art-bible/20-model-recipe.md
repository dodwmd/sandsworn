# Art bible 20: model recipe (high poly, bake, low poly, GLB)

Status: proposed. First applied to `harvester` (Meridian Glint Harvester). Sources: `assets/src/meridian/harvester*.py`, `assets/tools/export_glb.py`, chapters 00, 01 and 10. Every number below is from that model unless it says otherwise.

## 1. What a game GLB may carry

The renderer has no GLB loader yet, so nothing here is constrained by existing material code. The contract the models are authored to (proposed, confirm when `src/render/models.ts` lands):

| Channel                                   | Content                                                                                                          | glTF slot                                                      |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Base colour texture (sRGB)                | painted albedo with AO multiplied in at 45%; TEAM faces are neutral grey, luminance 0.45 to 0.74, mean about 0.6 | `baseColorTexture`                                             |
| Normal texture (tangent space, Non-Color) | baked from the high poly, MikkTSpace tangents                                                                    | `normalTexture`                                                |
| ORM texture (Non-Color)                   | R = ambient occlusion, G = roughness, B = metallic                                                               | `occlusionTexture` and `metallicRoughnessTexture` (same image) |
| Vertex colour `COLOR_0`                   | R = TEAM mask (hard edge per face), G = wear 0..1, B = 0                                                         | attribute                                                      |
| Nodes                                     | one per named part, pivot at the real joint, hierarchy per chapter 00 2.7b                                       | node tree                                                      |
| Empty nodes                               | `smoke_*`, `anchor_*` effect anchors                                                                             | empties                                                        |

The Tessarine value-split rule (chapter 11 section 3) is measured on the base albedo before this AO multiply; the 45% multiply stays in the shipped map for every model. Reconstruction: pre-AO texel = shipped base texel (sRGB-encoded, 0..1) / (1 - 0.45 x (1 - ORM red)), then decode to linear and take Rec. 709 relative luminance.

All three textures share one UV atlas, 512 px for every shipped vehicle and flier (chapter 00 1.2; the loader can mip down). One material, no alpha. Seat colour is never in the GLB: the shader does `mix(base, luminance(base) / 0.6 * seat, vertexColor.r)`.

## 2. Steps

1. Pick the class and target box from chapter 00 section 1.3, the faction rules from the faction chapter. Write the silhouette as 5 to 8 named volumes before any detail. Check it at 58 px/tile (`rts.png`) before going further.
2. Write one geometry module `<id>_geo.py` with `build(hp, wear)`. It returns named parts in world space (+Y forward, z up, tiles) and effect anchors. `hp=False` builds only the large forms with 0.02 to 0.03 chamfers; `hp=True` builds the same forms plus 3-segment bevels, panel gaps (inset grid), bolt rows, slotted vents, hatches, hoses, ladders and tyre detail. Never add a large form in only one of the two. Keep damage in one cumulative table per part; animated parts are built at rest and carry it as node rotation and offset. Each face carries three float layers: `region` (palette id), `team` (TEAM mask) and `part` (index).
3. Keep the low poly at or under the class cap in every wear state, with all swap-in parts (load stages, debris) counted. Drop bottom faces that sit on another part. Mark edges sharp above 50 degrees on the low poly (30 on the high poly), so 36 degree tyre facets and 45 degree chamfers smooth and the normal map does the rest.
4. Wear is geometry first: missing plates, a tilted door, an open lid, a collapsed cab, exposed frame ribs, smoke anchors. The paint shader adds scorch fans and rust on top. Build every state from the same function (`wear` 100, 60, 25, 0 for wreck); each state has its own bake.
5. Paint the high poly with one procedural shader (`<id>_paint.py`) keyed on `region`: palette base, enamel spall, edge chipping from the shading-vs-true-normal difference plus a Bevel node, rust streaks, soot, scorch fans, settled dust, storm frosting. Wear intensity per state is one number. TEAM faces end as luminance-only grey.
6. Bake (`<id>_bake.py`, headless, Cycles CPU, fixed seed): join the low parts, Smart UV Project at 80 degrees, average island scale, pack with 0.003 margin, then bake selected-to-active with cage extrusion 0.035: NORMAL (tangent), AO, and EMIT three times for colour, roughness and metallic. Pack ORM in numpy. Output `<id>_maps/wear<N>_{base,normal,orm}.png` plus `wear<N>_uv.npy`. An ore mask is baked too, so AO darkens ore less.
7. The model entry (`<id>.py`) rebuilds the joined low poly with the same UVs, splits it back into named parts with their pivots, and builds the glTF material from the maps. Vertex colour R and G are painted there, per corner.
8. Export with `assets/tools/export_glb.py <model.py> <size_class> <out.glb>`. It checks the triangle budget, the class envelope, one material and the ground contact, and exports parts and anchor empties. Read the GLB JSON once: `COLOR_0` only, one material, three textures, `occlusionTexture.index == metallicRoughnessTexture.index`.
9. Render with `<id>_render.py`: Cycles CPU, denoise, warm low sun, sand ground, seat tint through the TEAM mask in the preview material only. Required outputs: hero 3/4, rear, contact sheet, RTS and far RTS at every wear state, load stages (if any), a wear sheet, and a high-poly reference render to compare against the bake.
10. Review every render at full size and at 6x crop of the RTS image. Fix, rebake, re-render. Four passes minimum.

## 3. Pitfalls found

- Steep relief (tyre lugs, deep grooves) at 10 to 20 px on the atlas bakes as black and white noise; leave it out of the high poly or keep it under 0.003 tile.
- A side that widens going up faces down and is invisible from the 30 degree camera. Slope walls inwards so they face the sky; the TEAM plates sit on those slopes.
- TEAM share is measured on pixels at the RTS camera (chapter 00 2.3), never by area; check it per azimuth before baking, and keep the zone on parts that survive to the wreck.
- Doors and plates swung outwards break the class width envelope; rotate them in their own plane instead.
- Face attributes survive bmesh bevel only if re-copied from a neighbour; the geometry module does this.
- The shader palette must keep seat hues out of every non-TEAM texel (chapter 00 2.5); the preview shows it immediately.
- `bpy.ops.object.bake` with `use_selected_to_active` needs exactly one active low object, so bake the joined mesh and split afterwards.
- Smart UV Project and island packing are not bit-stable between runs, so the layout is unwrapped once and committed as `<id>_maps/wear<N>_uv.npy`: one row per mesh loop with the loop vertex position (x, y, z) and the UV. Bake and export apply it only when every stored position matches the built mesh loop for loop; a file that does not match is rejected, the mesh is unwrapped again, and the new file must be committed together with a rebake of that wear state.
- Anything that sits in front of a surface in the high poly (a gauge bar over a window) is hit by that surface's bake rays. Keep such swap-in parts out of the high poly and remap their UVs to a texel patch of a matching material (the ore gauge bars sample the ore heap).
- Blender 5.x: Mix node sockets share names, index them (float 2 and 3, colour 6 and 7); Sky Texture has `MULTIPLE_SCATTERING` and `aerosol_density`.

## 3b. Determinism rules (every model builder, read before writing one)

- Loop order of the built low poly must not depend on the process. Never iterate a `set`, or a `dict` or `set` keyed by BMesh elements or other objects (identity hashes differ per run), and never pass such a collection to a `bmesh.ops` call; build explicit lists in construction order. Even then `bmesh.ops.inset_region`, extrude and bevel return faces in a memory-dependent order, so every finished part is rebuilt in canonical order (faces sorted by rounded geometry, each loop starting at its lowest corner): `harvester_canon.canonical_bmesh`, called from `Part.finish`. New builders reuse it. Seed any randomness through the hash helper, never `random` without a seed.
- Commit the fingerprinted UV file per wear state (`harvester_uv.py` is the reference implementation: positions per loop, rejected on mismatch).
- Before committing a model, run the determinism check (two Blender processes, same corner multiset) and compare the exported GLB with a clean rebuild:

```
assets/tools/check_determinism.sh assets/src/<faction>/<id>.py 100 60 25 0
nix-shell -p python3Packages.numpy --run "python3 assets/tools/compare_glb.py <committed>.glb <rebuilt>.glb"
```

## 4. Re-run

The baked PNGs in `harvester_maps/` are gitignored (the GLBs embed them); the UV files are committed. Bake first on a fresh checkout: the bake applies the committed UVs when their stored positions match the built mesh, so it leaves tracked files unchanged, and export exits non-zero with the bake command if a map is missing. Review renders: only the curated set is committed, the rest of `assets/renders/` is ignored.

```
nix-shell --run "blender -b --factory-startup --python assets/src/meridian/harvester_bake.py -- 100 24"   # also 60 25 0
nix-shell --run "blender -b --factory-startup --python assets/src/meridian/harvester_render.py -- assets/renders/meridian/harvester 96"
SANDSWORN_SIZE_CLASS=heavy-vehicle SANDSWORN_WEAR=100 nix-shell --run "blender -b --factory-startup --python assets/tools/export_glb.py -- assets/src/meridian/harvester.py heavy-vehicle public/models/meridian/units/harvester.glb"   # also wear 60 25 0 as harvester-wear60.glb, harvester-wear25.glb, harvester-wreck.glb
```
