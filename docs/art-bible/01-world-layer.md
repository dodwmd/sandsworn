# Art Bible 01: World Layer

Scope: everything shared by all houses. Terrain, glint, chasm, destructible boulder, glass-storm weathering, sand erosion, sandwyrm-proofing, the sandwyrm, environment texture families, base palette and lighting. Faction chapters build on this and must not contradict it.

Tone: scarcity, heat, protective gear, function over decoration. Nothing here is ornament. Every surface shows what the weather has done to it and what someone did to survive that.

All references are real: aeolian sandblasting and fulgurite/desert-glass formation, barchan and linear dune morphology, desert fissures, arroyos and wadis (dry valleys), mushroom and pedestal rocks, boulder fields and talus, tafoni weathering, desert logistics, open-pit and borehole mining rigs, brutalist cast concrete, antlion larvae, lampreys, sand skinks and beetle elytra. No existing game, film, book or fan design is a source.

## 0. Pipeline facts the modeller must respect

Taken from `assets/README.md` and the code.

- 1 Blender unit = 1 tile. glTF export with +Y up. Blender +X is east, Blender +Y is north (render -z), so a model's west face is Blender -X.
- One material per model (instancing). Max texture 512 px per model. Embedded in the GLB.
- Budgets: about 1,500 triangles per unit, 5,000 per structure.
- Terrain today is one flat quad per tile coloured per vertex. The kinds that exist in code are exactly `sand`, `rock`, `glint` plus the boolean `slab` layer (`src/render/terrainData.ts`, `src/data/schema.ts`). Map rows use `.` sand, `#` rock, `g` glint.
- Proposed, awaiting code (art contracts only, nothing here exists in `src/` yet): a fourth kind `chasm` (rows `~`), defined in 1b, and the destructible boulder, a prop with two standing states (intact, cracked) plus a one-shot destruction animation, not a tile kind, defined in 1c. A boulder stands on a `rock` tile and, once destroyed, that tile is plain flat rock again. Both are art-only: this chapter says nothing about pathing, weapons, hit points or damage rules.
- Dunes, ridges and cliffs remain props or shader effects over existing tiles, not new tile kinds. The chasm is the only proposed terrain depression and the only proposed new kind.
- Level 01 is 96 by 96 tiles. Camera is an RTS camera looking down at an angle. Design for a unit about 12 to 40 px on screen.
- Fog has three states: hidden (alpha 255), explored (alpha 140), visible (alpha 0) in `src/render/fog.ts`.

## 1. Glint

### 1.1 What it is

A crystalline mineral that grows in dry seabeds. Physically it is brittle glassy salt-like crystal grown from brine evaporation (think gypsum selenite rosettes and desert-rose crystals). It is a resource that people strip with machines, not a gem. It reads as a faint, readable shimmer, not a neon glow. There is no emissive bloom on it.

### 1.2 Palette

| Role                     | Hex       | Note                                                                                                               |
| ------------------------ | --------- | ------------------------------------------------------------------------------------------------------------------ |
| Tile base (current code) | `#DF8020` | `GLINT_COLOR` in `terrainData.ts`. Keep as the distant, zoomed-out read.                                           |
| Crust, dull              | `#B87A32` | Weathered crystal skin, matches the sand it sits on.                                                               |
| Crystal body             | `#E3A24A` | Main lit facets.                                                                                                   |
| Crystal edge/spark       | `#F4DFA8` | Pale cream, the only bright value. Specular only.                                                                  |
| Cold glint tint          | `#BFE6E8` | Faint cyan-white sparkle, used on at most 1 in 8 sparks. Gives separation from amber sand and amber house colours. |
| Shadow in crevices       | `#5A3A1C` | Dark brown, never black.                                                                                           |

### 1.3 Material behaviour

- Principled BSDF: base colour from the ramp above, roughness 0.35 to 0.5 on facets, 0.8 on the crust, specular 0.5, no emission. Subsurface off in the GLB (not exported); fake translucency by lightening thin edges in the vertex colour.
- Shimmer is a view-dependent specular flicker from tiny facet normals, not an animated glow. In the browser: a noise-driven normal perturbation with a very slow time term (period 6 to 10 s) so the field sparkles when the camera or sun moves relative to it. Amplitude is low. No bloom, no additive blending.
- Colour must stay inside the ramp. Peak luminance of any glint pixel stays under the brightest sand highlight by at least 10 percent so it never reads as a light source.

### 1.4 In-ground field

Level 01 has five fields (radius 4 tile squares, 6000 to 9000 glint spread over the glint tiles in the square, `levels/level-01.json`). A field is a patch of glint tiles on sand, not a regular square. Rules:

- Irregular edge. The glint decal breaks up into a salt-pan pattern of cracked polygons, 0.3 to 0.6 tile cells, with dark brown seams.
- Raised crust. Crystals stand up to 0.12 tile above the sand, clustered rosettes 0.1 to 0.25 tile wide. Height only matters in lit relief and in the depletion stages; the sim tile stays flat.
- A thin dark lip of wind-packed sand rings the field on the leeward (east) side.
- No two adjacent glint tiles may use the same rosette layout. Use 4 decal variants per stage chosen by tile coordinate hash.

### 1.5 Depletion stages

The sim holds an amount per tile. A level spreads `amount` over the glint tiles of the field, so each tile starts with a different count (for example 6000 over 25 tiles is 240 per tile). Staging is therefore by the fraction of that tile's own starting amount. When a tile reaches 0 it becomes `sand` (`data-model.md`, glint fields). The render today has no stages (one colour per tile); the stages below are the target.

| Stage    | Remaining of tile start | Look                                                                                                                                              |
| -------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3 Rich   | more than 66 percent    | Full rosettes, 0.12 tile tall, strong sparkle. Vertex colour `#DF8020`.                                                                           |
| 2 Worked | 33 to 66 percent        | Rosettes broken, half height, scuffed paths where harvesters turned. Colour `#C9742A`.                                                            |
| 1 Thin   | 1 to 33 percent         | Crust only, scattered shards, sand showing through. Colour `#B8803E`, sparkle at 25 percent.                                                      |
| 0 Spent  | tile is now sand        | Plain sand with a faint darker stain `#C9A66C` and a few tracks. After about 30 s the stain fades to nothing so the map does not fill with scars. |

Stage must be readable at zoomed-out RTS scale from colour alone: amber to tan to sand, decreasing saturation. The pattern change is the second cue. Four stages means vertex colour, not geometry, carries them in the cheap path.

### 1.6 Carried cue on the harvester

Harvester capacity is 500, rate 2 (`units.json`). The hopper is open-topped and visible from above and from the rear three-quarter view.

- Empty: dark hopper floor `#4A4034`, no crystal.
- Loading: crystals pile up in 4 steps (0, 25, 50, 75 percent, full), a mesh swap or a vertex-animated pile, same material. Pile colour from the glint ramp with the cream sparkle.
- Full: heaped above the rim 0.1 tile. A loaded harvester must be spotted at RTS zoom by the amber mound in a grey vehicle.
- Spill: a short trail of 3 to 4 crystal chips when it dies. If it is devoured while loaded the cargo is lost (spec edge case), so no spill on a devour, only on a conventional kill.

### 1.7 Refined output

At the refinery glint becomes supplies. Show it as dense, drab ingots: squared blocks `#6E6A5E` with a faint amber vein `#C9742A`. Chunky, stackable, utilitarian, like cast pig iron. Stacks sit at the refinery dock. The refinery exhaust is pale dust, not coloured smoke. Refined output must be duller than raw glint: raw sparkles, refined does not.

### 1.8 Reading at RTS zoom and in fog

- Zoomed out: field is an amber patch with a dotted lighter speckle. Speckle size scales so that at the farthest zoom it still comes out 2 to 3 pixels.
- Close: rosettes and cracked pan edges.
- Fog: explored fog is alpha 140 of the fog colour (see 6.3). Glint keeps hue but loses speckle, that is the shimmer must be drawn below the fog layer so fog darkens it and the sparkle dies. Hidden fog covers it fully. Do not draw glint through hidden fog as a minimap-style cue.
- A glint field should never be lighter than a rock-and-slab pad, otherwise it reads as buildable.

### 1.9 Browser budget

- One shared terrain material, one 1024 px glint albedo plus normal tile (see 5), no per-field draw calls.
- Sparkle: either a single extra texture lookup with scrolling-free noise and a uniform time, or a 64-instance thin-instance quad set per visible field with a billboard sparkle texture. Choose the shader; no CPU particles for glint.
- Max 150 particles on screen for all glint effects (harvest dust, spill) combined. Harvest dust is the same sand-dust puff as 3.7, tinted `#E3C27A`.

## 1b. Chasm (proposed tile kind)

Status: proposed, awaiting code. Map row character `~`. The kinds stay sand, rock, glint, chasm plus the slab layer. Slab never lies on a chasm tile, and no art here asks it to. A chasm is permanent terrain: it reads as ground no unit can cross, the opposite of a boulder (1c), which can be broken. Pathing and every other rule belong to code, not to this chapter.

### 1b.1 What it is

A ground fissure or a dry valley. Real references: desert fissures that open along a fault or a desiccation line, arroyos and wadis cut by flash floods, and dry stream beds with a packed sediment floor. It is cut ground, not a hole in the world: strata run horizontally down the walls and the floor is dust and rubble, never a void and never lava or water.

### 1b.2 Two variants, one tile kind

The variant comes from the width of the run of `~` tiles, not from a second character. The renderer decides it per tile in two steps: a `~` tile is valley when it belongs to a 2 by 2 block of `~` tiles (an 8-neighbour test), otherwise crack. The piece inside that variant then comes from the 8-neighbour mask, plus the side neighbours' variants for a valley tile (1b.5).

| Variant | Run width                                 | Visible opening                                                                                    | Depth below ground | Floor                                                  |
| ------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------ |
| Crack   | 1 tile                                    | 0.3 to 1.0 tile inside the tile, noise-warped (hash seed), always 0.5 at a shared tile edge (1b.5) | 0.8 tile           | Mostly hidden by walls and shadow, dark, a few pebbles |
| Valley  | 2 to 6 tiles (P), diagonal runs 4 or more | the whole run, shoulders 0.1 tile                                                                  | 0.5 tile           | Fully visible, packed sediment with dry polygon cracks |

A run wider than 6 tiles is a basin and is not specified here. Where a crack meets a valley, anywhere along an edge or beside a valley corner, one crack per valley tile (V5 is unsupported), the valley tile at the junction carries a mouth piece, a 0.5 tile opening in its wall that the crack walls end flush against (1b.5): the crack mouth in mid-edge, the edge plus mouth beside a corner.

### 1b.3 Palette

No pure black and no amber. Every colour keeps an HSV value of at least 0.15 (the shadow floor of 6.3). Apart from the rim lip, every colour has a relative luminance (linear, Rec. 709 weights) below that of rock `#605850` (0.100), so the chasm never reads as more rock.

| Role               | Hex       | Note                                                                            |
| ------------------ | --------- | ------------------------------------------------------------------------------- |
| Rim lit lip        | `#8A7E70` | Thin worn band on the lip, 0.05 tile. The only light value of the family.       |
| Wall, lit          | `#4F473F` | Result: the albedo lit by the 6.3 sun on walls facing the sun (south and west). |
| Wall, shadow       | `#352F2A` | Result: the albedo in shadow on walls facing away (north and east).             |
| Wall albedo        | `#524A42` | The only wall colour in the texture of 5.7. 3 to 5 strata bands, 0.05 to 0.12.  |
| Crack floor        | `#27221D` | Darkest value, never black.                                                     |
| Valley floor       | `#584A38` | Muted warm sediment, saturation under 0.40 so it is not amber. Shade `#463B30`. |
| Floor polygon seam | `#4A3F33` | Dry cracks on the valley floor, 0.02 tile.                                      |

The lit and shadow wall hexes are the reference look under the sun of 6.3, checked in the preview (#425). They are not painted into the texture, so the shadow is not darkened twice. The wall albedo `#524A42` is what the wall texture carries; strata bands vary around it by at most 10 percent in value.

Contrast rules, checked at a unit size of 12 to 40 px (section 0) and 27 to 90 px per tile (chapter 00 1.2). Figures are relative luminance as a percent of rock (0.100):

- Interior colours stay at or under 75: valley floor 72, wall albedo 71, lit wall 65, seam 52, valley shade 46.
- The crack (floor 17, shadow wall 29) stays at or under 30, so it is the darkest thing on the ground.
- The valley floor is the lightest interior colour, lighter than the lit wall and the shadow wall, so the floor reads as a floor.
- The rim lip (214) is at least 2 times the lit wall (3.3 times), so the lip edge reads.

A crack is told from a rock shadow by its edge line (rim plus a wall with strata), not by value alone.

### 1b.4 Depth read at the 30 degree camera

The camera looks down at 30 degrees above the horizon and can rotate, so a painted wall would be wrong from three of four sides. Depth is therefore real, low-poly geometry and the light is the shader's:

- Each chasm tile is a recessed one-tile piece: floor at the depth in 1b.2 and wall quads along every side that borders a non-chasm tile, and along both sides of a mouth opening (1b.5). The rim stands 0.03 tile proud of the ground, a thin lip.
- The wall on the far side from the viewer is the one in view. Its shading comes from the world sun and the viewing angle, not from a fixed far wall, because the camera rotates: a far wall that faces the sun catches the light on its upper 25 percent, a far wall on the shadow side reads by its rim line and strata. Either way it darkens toward the floor with ambient occlusion baked at the foot, so it reads as a vertical face of about 0.43 tile (valley) on screen, 25 px at 58 px/tile and 12 px at the far zoom. The near wall is hidden behind its own lip, which is correct.
- Lit rim and shadow wall come from the single world sun (6.3), derived in the shader from the world normal like windward in 2.3. Light direction is not baked into the pieces, because they are placed in 90 degree steps. Baked: ambient occlusion and strata only.
- Cast shadow: the lip's shadow falls on the floor to the north-east. For a 0.5 tile valley and a 50 degree sun it is about 0.42 tile long, a band under the south and west lip. A crack floor is entirely in shadow.
- Edge: the rim line is noise-warped 0.05 to 0.12 tile inside the tile and returns to the nominal wall line (shoulder 0.1) at every shared tile edge, so adjacent pieces meet flush like the crack edges of 1b.5. The lip has a 0.03 tile overhang (undercut lip), and there is a spill of loose pebbles at the foot of the wall. Strata are horizontal and match the bedrock strata of 5.3.

### 1b.5 Piece list

One-tile meshes in one GLB with named nodes, one material using the three maps of 5.7, at most 80 triangles each, origin at tile centre, z 0 at ground level. Authored in one orientation, placed in 90 degree steps.

Selection has two steps (1b.2): variant from the 2 by 2 block test, then the piece from the key. The key is defined once, for every chasm tile: its 8-neighbour mask plus the variant (crack or valley) of each side neighbour that is chasm. All counts in this section count keys this way. A crack piece depends on the mask alone and ignores the variants, but its keys are still counted with them. A valley piece needs the variants, because a crack opening needs wall on both sides and the mask cannot tell a crack neighbour from a valley neighbour. A side neighbour that is chasm is a crack tile or a valley tile by the same 2 by 2 rule, applied to its own neighbours. Straight and edge each have two hash variants, picked by coordinate hash. A tile is valley when some side pair and the diagonal between them are all chasm (for example N, E and NE); every other chasm tile is crack.

The table covers every reachable key. "Sides" are the chasm sides among N, E, S, W. A diagonal is "far" when it lies between two chasm sides, "near" when a missing side touches it. Near diagonals never change the piece. Rotation is in 90 degree steps. A key is reachable when some map produces it under the 2 by 2 rule. A script kept out of the repository enumerated every assignment of the 21 tiles that decide a tile and its four side neighbours (the 3 by 3 block plus the 12 tiles at distance two along the axes), with the centre chasm. It found 256 masks (161 crack, 95 valley, no mask in both) and 446 reachable keys under that definition (335 crack, 111 valley). Each key matched exactly one row below or is declared unsupported, and the row key counts sum to 446.

| Row | Variant | Chasm sides                     | Diagonals and side neighbours                                                              | Piece                        | Rotation, mirror    | Masks       | Keys |
| --- | ------- | ------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------- | ------------------- | ----------- | ---- |
| C1  | Crack   | none                            | any                                                                                        | isolated                     | none                | 16          | 16   |
| C2  | Crack   | one                             | any                                                                                        | end cap                      | 4 rotations         | 64          | 112  |
| C3  | Crack   | two opposite (N and S, or E, W) | any                                                                                        | straight (2 hashes)          | 2 rotations         | 32          | 98   |
| C4  | Crack   | two adjacent                    | the diagonal between them is missing                                                       | corner                       | 4 rotations         | 32          | 72   |
| C5  | Crack   | three                           | both far diagonals are missing                                                             | T                            | 4 rotations         | 16          | 36   |
| C6  | Crack   | four                            | all four missing                                                                           | cross                        | none                | 1           | 1    |
| V1  | Valley  | four                            | all four present, all sides valley                                                         | interior                     | none                | 1           | 1    |
| V2  | Valley  | four                            | three present, one missing, all sides valley                                               | inner corner                 | 4 rotations         | 4           | 4    |
| V3  | Valley  | four                            | two present, the two missing diagonals share a side, that side is a crack, the rest valley | crack mouth                  | 4 rotations         | 4           | 4    |
| V4  | Valley  | four                            | two present, the two missing diagonals are opposite, all sides valley                      | unsupported (authoring rule) | not drawn           | 2           | 2    |
| V5  | Valley  | four                            | one present, three missing, two sides are cracks                                           | unsupported (authoring rule) | not drawn           | 4           | 4    |
| V6  | Valley  | three                           | both far diagonals present, all chasm sides valley                                         | edge (2 hashes)              | 4 rotations         | 16          | 16   |
| V7a | Valley  | three                           | one far diagonal missing, the side beside it that touches the open side is valley          | edge plus inner corner       | 4 rotations, mirror | 16 (in V7b) | 16   |
| V7b | Valley  | three                           | one far diagonal missing, the side beside it that touches the open side is a crack         | edge plus mouth              | 4 rotations, mirror | 32          | 32   |
| V8  | Valley  | three                           | both far diagonals missing                                                                 | none: this is C5, a crack T  | see C5              | in C5       | 0    |
| V9  | Valley  | two adjacent                    | the diagonal between them is present, both sides valley                                    | outer corner                 | 4 rotations         | 32          | 32   |

Row V7 has 32 masks and 48 keys. In 16 masks the near diagonal beside that side is missing, so the side is always a crack (V7b only). In the other 16 masks the side is a crack or a valley depending on tiles two steps away, which gives 16 keys in V7a and 16 more in V7b. The mask alone cannot separate them, which is why the key carries the neighbour variants. In every other valley row the side neighbours are fixed by the mask: valley, except the one forced crack side of V3 and the two of V5.

Crack opening width, chosen: every crack piece and every mouth opening is exactly 0.5 tile wide at the middle of the tile edge it shares, centred on that edge middle. The wobble of 1b.2 (0.3 to 1.0 tile, noise-warped) lives only inside the tile and returns to 0.5 tile at each shared edge, so any crack piece joins any other crack piece or mouth flush with no seam. The wobble is not world-space noise. The opening leaves 0.25 tile of wall on each side of the edge middle, so in the edge plus mouth piece the opening sits beside the corner with wall on both sides: the edge wall on one side and the concave wall round the missing diagonal on the other.

Crack mouth (V3): a crack tile that meets a valley mid-edge. The valley tile at the junction has all four sides chasm, because the crack tile counts as chasm. Its two diagonals beside the crack are missing, because otherwise the crack tile would sit in a 2 by 2 block and be valley. Two missing diagonals that share a side are therefore the normal mask for a mouth. The crack tile itself is row C2, an end cap whose closed end faces away from the valley, or a longer run (C3).

Edge plus mouth (V7b): a crack that meets a valley beside a valley corner. The valley tile has three chasm sides and one far diagonal missing, and the chasm side next to that diagonal and to the open side is a crack. That crack opens onto the tile beside the corner: the open-side edge wall runs up to the opening on one side and the concave wall round the missing diagonal bounds it on the other. A crack may meet a valley anywhere, including beside a valley corner (owner decision), but only one crack per valley tile (V5 is unsupported). A valley tile whose three chasm sides have both far diagonals missing is a crack T (C5), so it needs no valley piece.

Pieces (one GLB):

| Variant | Piece                  | Look                                                                                                  |
| ------- | ---------------------- | ----------------------------------------------------------------------------------------------------- |
| Crack   | isolated               | A short pit, rounded at both ends.                                                                    |
| Crack   | end cap                | The crack ends: one closed rounded end.                                                               |
| Crack   | straight (2 hashes)    | Walls on both long sides.                                                                             |
| Crack   | corner                 | The crack turns 90 degrees.                                                                           |
| Crack   | T                      | Three arms.                                                                                           |
| Crack   | cross                  | Four arms, a crossing.                                                                                |
| Valley  | interior               | Floor only, 2 triangles.                                                                              |
| Valley  | edge (2 hashes)        | One wall along the open side.                                                                         |
| Valley  | edge plus inner corner | One wall along the open side, and a concave wall at one far corner.                                   |
| Valley  | edge plus mouth        | As edge plus inner corner, with a 0.5 tile opening beside the corner where the crack walls end flush. |
| Valley  | outer corner           | Convex corner, walls on two adjacent sides.                                                           |
| Valley  | inner corner           | Concave corner, the wall wraps round the missing diagonal.                                            |
| Valley  | crack mouth            | A 0.5 tile opening in the middle of one side, wall on both sides, where the crack walls end flush.    |

That is 7 crack pieces (6 shapes, straight twice) and 8 valley pieces (7 shapes, edge twice), 15 pieces in all, at most 15 times 80, which is 1,200 triangles for the whole GLB. The pieces add no texture memory: they share the three chasm maps already counted in 5.5, so the total stays 12.60 MB. A single `~` tile is row C1; a valley never has one, because it needs a 2 by 2 block. Authoring rule for the two unsupported rows: V4 is a diagonal pinch, two valley parts touching at opposite corners of one tile, with all four side neighbours valley; V5 is two cracks meeting one valley tile. Neither is drawn, so the map author avoids them. A diagonal valley therefore needs at least 4 tiles per row or column: at 3 the centre tiles are V4, and at 2 it breaks into a zigzag of crack corners (C4), which is a crack and not a valley.

### 1b.6 Blending to neighbours

3.6 applies. The rim and walls live inside the chasm tile, so neighbours need no piece. Sand to chasm: drift spills over the lip across 6 to 10 percent of the tile and half-buries it. Rock to chasm: rough broken lip, a fringe of pebbles. Slab is never adjacent (no art is provided for it).

### 1b.7 Fog and renderer note

Explored fog darkens the floor like any ground and hidden fog hides it (1.8). Terrain today is flat quads; the recessed pieces need a per-tile mesh, a render-side addition (section 7).

## 1c. Destructible boulder (proposed prop)

Status: proposed, awaiting code. The boulder is a prop, not a tile kind. It stands on a `rock` tile and has two standing states, intact and cracked, plus a one-shot destruction animation. When the animation ends the prop is gone and the tile is plain flat rock, exactly the rock texture of 5.3. Nothing lasting is left behind.

### 1c.1 Design intent

Boulders wall off a glint field so the player must build an army to open it, and close a hidden back entrance into a base. They sit mainly in gaps between rock and chasm, at chokepoints and in front of glint fields. At the RTS camera one look must say: a blocker you can break. It is distinct from the permanent chasm (1b) and from decorative outcrops (5.3, 5.6).

How it reads apart from an outcrop: it is a larger, fractured, lighter-weathered mass that fills its tile nearly edge to edge, so a row of them seals a gap. Even intact it carries stress cracks (see 1c.3). An outcrop is darker (level 3), smaller, rounded and unbroken, and a chasm is a dark depression. Which units or weapons can destroy it, its hit points and all rules are out of scope here.

### 1c.2 Real references and shape

Weathered sandstone and basalt blocks, mushroom and pedestal rocks, exfoliation and spalling, tafoni pitting, boulder fields and talus. No game, film or book design is a source.

Silhouette as named volumes (chapter 20 step 1): `body` (a blunt wedge, the mass), `cap` (a heavier upper lobe, 0.96 to 1.0 tile wide), `pedestal` (the undercut base, about 0.8 tile wide, which is 17 to 20 percent narrower than the cap and inside the 10 to 20 percent of 3.2), `shoulder` (a smaller lobe on the east), `foot_pile` (a few stones at the base that reach 0.9 tile wide, so a row of boulders still closes the gap at ground level and at the cap).

### 1c.3 Size, budget and palette

- Footprint 1 by 1 tile, art box 1.0 by 1.0, nothing outside it: pedestal about 0.8, foot pile 0.9, cap 0.96 to 1.0 tile wide. Height 1.0 to 1.2 tile, taller than infantry (0.85 to 0.95) and heavy vehicles (0.65 to 0.90) in chapter 00 1.2, and shorter than the emplacement, which chapter 00 1.3 sets at 1.3. Section 4.4 of this chapter lists the emplacement at 1.3, as chapter 00 1.3, chapter 10 appendix D and chapter 11 appendix D do (it said 0.7 before the emplacement model; owner to confirm). Reads at 58 px/tile and at RTS size. It is the one prop allowed to look like a block (5.6).
- Size class: `prop 1x1` (chapter 00 1.2, `prop-1x1` in `assets/tools/scene_kit.py`) for the standing states; the destruction GLB exports as `structure-medium` (`env: None`).
- Export contract: one GLB per state, each checked alone by `export_glb.py`. This table is the only place these numbers live; 1c.4, 1c.5, 1c.6 and 5.6 cite it. One material, 512 px, three maps (chapter 20), no combined budget. Neutral prop: no TEAM mask; vertex colour R 0, G wear. Triangle targets sit under the `prop 1x1` hard max of 1,000.

| GLB                   | Export class                     | Envelope                                        | Triangles                       | Pose at export                                                                                          |
| --------------------- | -------------------------------- | ----------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `boulder_intact`      | `prop-1x1`                       | Checked: 0.95-1.0 x 0.95-1.0 x 1.0-1.2          | 600 target                      | Standing mass                                                                                           |
| `boulder_cracked`     | `prop-1x1`                       | Checked: 0.95-1.0 x 0.95-1.0 x 1.0-1.2          | 600 target (includes the chunk) | Standing mass, `chunk_shifted` offset 0.05 tile                                                         |
| `boulder_destruction` | `structure-medium` (`env: None`) | None: not checked, triangles and materials only | 300 (5 chunks of 60)            | Each chunk at its start position, the instant of shatter, inside the intact volume; it need not fill it |

`export_glb.py` fails a checked dimension below 0.95 times the lower bound or above the upper bound, so the intact and cracked footprint of 0.96 to 1.0 and height of 1.0 to 1.2 pass, and a narrower mass fails. `structure-medium` has no envelope in `scene_kit.py` and a hard max of 3,500, so 300 triangles pass. The `prop 1x1` row (envelope 0.95-1.0 x 0.95-1.0 x 1.0-1.2, tris 600 / 1,000, texture 512 px, pivot at tile centre with z 0 at ground) covers intact and cracked; the destruction GLB is exempt from its envelope.

- Palette from the scree row of 5.3, lighter than the bedrock outcrops so it separates from them: base `#6E6458`, shade `#554C42`, highlight `#867A6C`. Add two values: fresh fracture face `#8A8072` and fracture shadow `#3A342E`.
- Wear (2.4 level 3 scenery, but lighter weathered): G 0.5 at the base to 0.8 on the sun-bleached top. Frost on windward (west) faces (2.3 layer 4), tafoni pits on the leeward (east) side, a sand ramp 0.1 to 0.3 tile on the west (3.1), contact blend of 3.5.
- Stress cracks on every state: intact has two or three fine surface cracks in `#3A342E` (texture only) and a visible joint line; they are what says "breakable".

### 1c.4 States

Names are `boulder_intact`, `boulder_cracked`, `boulder_destruction`, one GLB each, with the export class, envelope, triangles and pose in the table of 1c.3. Which is shown is the code's decision; the art defines the looks. The cracked state is a damage stage, the look of a boulder that has taken damage but still stands. A threshold (such as half remaining) is for the code issue.

| State       | Look                                                                                                                                                                                       | Parts                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Intact      | One mass, undercut base, fine stress cracks, a joint line                                                                                                                                  | `body`, `cap`, `pedestal`, `shoulder`, `foot_pile`                              |
| Cracked     | Deep fracture lines 0.03 tile wide at the middle and tapering to hairlines at the ends (1 px at 27 px per tile) in `#3A342E`, a split face in fresh `#8A8072`, one chunk shifted 0.05 tile | Same parts, `chunk_shifted` offset, fracture lines in the texture               |
| Destruction | One-shot animation (1c.5): the mass is replaced by 3 to 5 chunks that are thrown, fall, settle and are removed                                                                             | `chunk_1` to `chunk_5` (3 to 5 present), each 0.15 to 0.4 tile, under 0.25 tall |

The final frame is not a state: the prop is removed and the tile draws as flat rock.

### 1c.5 Destruction animation

Render-side and cosmetic. Times are render seconds from the moment the code starts it. Chunks are meshes whose poses come from a sidecar clip (`sandsworn-prop-clip/1`, 8 to 12 frames of node transforms at listed times, assets/README.md Animation sidecars; the GLB holds the start pose only); the rest are particles.

| Beat         | Time         | Content                                                                                                                                      |
| ------------ | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Blast        | 0 to 0.10 s  | One pale yellow-white sprite, the brightest thing on screen (6.3), no bloom. 1 particle.                                                     |
| Shatter      | 0 to 0.5 s   | The main body is replaced by the 3 to 5 chunks, thrown 0.5 to 1.2 tiles on arcs. Plus 4 chip particles in boulder colours.                   |
| Fall         | 0.3 to 1.0 s | Chunks land, bounce once (0.1 tile). Dust plume in the sand palette `#D7BC8A`, alpha 0.5 to 0, the puff sheet of 3.7, 8 puffs drifting east. |
| Settle, fade | 1.0 to 1.8 s | Chunks stop, sink 0.1 tile and shrink to nothing under the thinning dust. 2 landing puffs.                                                   |
| End          | 2.0 s        | Props removed, no decal and no scorch kept. The tile is flat rock. Any leftover debris is cosmetic and gone by this frame.                   |

Budget: 15 particles per destruction (1 blast, 4 chips, 8 plume, 2 landing), charged to the 300 live dust particles of 3.7, so ten at once use 150 of 300. When that budget is full the oldest plume particles drop first; the blast and the chunk motion never do. The blast, chip and puff sprites share one atlas: the 3.7 sheet grows from 4 to 6 frames (blast, chip), 64 px each, 384 by 64 RGBA, 0.09 MB, outside the ground total of 5.5. With one atlas the particles batch into one draw call. The chunks are separate clip-driven nodes (1c.4), up to 5 meshes per destruction, drawn instanced per node, so one destruction adds at most 6 draw calls (1 particle batch, up to 5 chunk draws) and ten at once still add at most 6, because the same five chunk meshes are instanced across them.

### 1c.6 Level 01 counts

| Prop    | Count (level 01) | Tris | Notes                                                   |
| ------- | ---------------- | ---- | ------------------------------------------------------- |
| Boulder | 12               | 560  | Counted at the heaviest standing state, cracked (1c.3). |

Worst case 12 times the cracked count of 1c.3 is 6,720. The props of 5.6 total about 36,800 for the whole level, so about 43,500 if everything were in view, but the 40,000 cap is on screen and the far zoom (27 px/tile) sees a fraction of the 96 by 96 map. Design rule: no more than 6 boulders in any 40 by 24 tile window, at most 3,360 on screen.

## 2. Glass-storm scarring

### 2.1 Physics being modelled

Wind-driven sand and dust blast surfaces. Real aeolian abrasion produces ventifacts: pitted, polished and faceted stone facing the wind, with a smooth sheen on the windward side and grooves and flutes leeward. Strong dust also fuses at high temperature or after lightning into fulgurite-like glassy crust. The storms in this setting carry glass-fine particles, so exposed surfaces are not just worn but frosted.

### 2.2 One world wind direction

The prevailing scouring wind is one constant: it blows from the west toward the east (the first storm in level 01 travels `dir` 0 east). All weathering uses it.

- Windward = the west face of everything (Blender -X). Leeward = east (Blender +X).
- Storm fronts in level 01 arrive from several directions (`dir` 0, 90, 225, 180); that is a gameplay event, not the long-term scour. Do not rotate scarring per storm. The art records the geological average. See Conflicts at the end.
- A model is authored once in its own frame facing +Y (chapter 00 C1 decision). When the game rotates a structure or a unit, the shader must derive windward from the world normal, not the model's. Windward is not baked into vertex colour (channels in 2.3 are taken); see 2.5.

### 2.3 Layering recipe

One material per model, so scarring is data on the mesh:

Vertex colour channels (RGBA, linear, 8-bit):

Chapter 00 (2.1, 2.4) owns the channel assignment and wins over any earlier text:

- R: TEAM mask (1 = recolourable zone, 0 = not). Hard-split edges. Not a wear value.
- G: wear (0 smooth and clean, 1 fully worn). Drives pitting depth, paint loss and the damage overlay.
- B: unused, keep 0.
- A: ambient occlusion baked when the model has no ORM map; a baked model keeps AO in the ORM red channel (chapter 20).

Windward exposure and sand deposit are not stored per vertex. The shader derives windward from the world normal dotted with the -X vector (times A), and sand deposit from world height and normal.z (raised on low faces, upward faces and sheltered corners). Used by erosion, see 3.

Texture mask path, if a model needs more than vertex density gives: one 512 px texture holding RGB albedo, a second 256 px mask (pit, frost, dust). Prefer vertex colour (R and G are taken by TEAM and wear). A structure has at least enough vertices at its edges for a clean gradient; subdivide before baking.

Layers, bottom to top, in the shader:

1. Base albedo from the model's material colour.
2. Paint wear: mix toward the underlying metal or concrete by G (wear) times a tileable noise.
3. Pitting: a tileable pit-and-grain normal, strength wear (G) times shader windward. Small round pits 0.01 to 0.03 tile.
4. Frost sheen on windward faces: raise roughness to 0.65 and lighten albedo by about 8 percent `#D8D2C4` mix by shader windward times wear (G). This is the etched look, not shine. Roughness goes up when etched, not down.
5. Polished scour on the edge facing wind: a thin 0.02 tile bevel with roughness 0.3, a streak where grit stripped paint to bare metal.
6. Sand deposit: mix toward `#CFAF76` by the shader-derived deposit term, applied last, so sand covers pits.

### 2.4 Intensity levels

| Level | Meaning               | G wear      | Pitting                              | Who                                                                                                                     |
| ----- | --------------------- | ----------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| 0     | Fresh, factory finish | 0 to 0.05   | none                                 | Brand-new tutorial props, UI previews and shop icons only                                                               |
| 1     | Light, maintained     | 0.1 to 0.3  | faint on windward edges              | Structures on slab, the yard and refinery interiors, infantry gear, lifters (kept in hangars)                           |
| 2     | Weathered             | 0.35 to 0.6 | clear on windward faces, frost sheen | Vehicles that work the open: harvesters, tanks, buggies, artillery, outer structures such as emplacements and batteries |
| 3     | Scoured               | 0.65 to 0.9 | deep, streaked, bare metal on edges  | Scenery: abandoned wrecks, exposed ridge rock, markers and outer ruins; and the wyrm hide                               |

Rules: Level 2 is the default for anything in the open. A house identity colour (see 6) must stay readable at level 3, so the faction accent zone must be marked at least 0.1 wear lower than the rest of the model. Tessarine light vehicles trend up one level because they are always travelling; Meridian bunker structures stay at level 1 to 2 because they are maintained. Keep it as a bias, not a re-skin.

### 2.5 Rotation caveat

Vertex-baked windward is only correct at the authored rotation. Mitigation: units rotate constantly, so for units use only the wear channel (G) and the pit normal, not the windward sheen. Structures, which have fixed rotation in practice, may use the shader windward term.

### 2.6 Browser notes

No extra textures per level. A 128 px tileable pit normal shared by the whole scene (also the rock normal). Cost is one sample in the fragment shader.

## 3. Sand erosion

### 3.1 Drifts and burial

Dune morphology: wind builds asymmetric forms with a gentle windward (west) slope and a steeper slip face leeward (east), with a sharp crest.

- Anything with a west wall grows a small ramp of sand against that wall, 0.1 to 0.3 tile high, and a scour pocket on its leeward corner.
- Structures sit on slab so they are not buried; slab edges are still dusted. The shader sand deposit term (2.3) is high on top faces and on the lee notch.
- Abandoned wrecks and scenery are half buried: the lower 30 to 60 percent hidden by a drift that follows the leeward-slope profile. These are props, not terrain tiles.

### 3.2 Undercut plinths

Wind and sand also scour around obstacles. The ground just east of a bare standing rock or a structure edge is cut away. For wrecks and rock outcrops, model a pedestal: the base is narrower than the top, 10 to 20 percent, like a real mushroom rock or deflation pedestal. Never use this on proofed structures; their footing is the opposite (4.2).

### 3.3 Scoured edges

Slab and rock boundaries: the slab edge is a clean concrete line chipped by sand, 0.03 to 0.08 tile chips; the rock edge is a rough, broken line with a fringe of pebbles; sand meets both with a thin darker wet-looking fringe.

### 3.4 Tracks

Vehicle tracks are a decal, not geometry:

- Wheeled: two parallel dashed lines, 0.1 tile wide, darker sand `#BE9A60`.
- Tracked: a continuous cleated imprint with chevrons.
- Harvesters leave a wider scuffed trail and a few crystal chips.
- Tracks fade to nothing in about 20 s, because wind refills them; faster in the east of a storm. Maximum 200 live track decals, in a ring buffer.
- On rock and slab no tracks, only dust puffs.

### 3.5 Ground contact blending

Where a model meets terrain, hide the join:

- Every model's bottom 0.1 tile uses the shader sand deposit term to tint toward the surrounding tile colour.
- Wheels and tracks sink 0.03 tile into sand and show a small sand lip.
- Structures on slab: no blending, a hard line with a thin dust skirt (soft quad, 0.2 tile).
- A baked contact shadow quad per model, 0.3 alpha, no real-time shadows for units (budget). Structures may have one directional shadow cascade.

### 3.6 Tile-edge transitions

Terrain is per-vertex colour per tile today, which gives hard tile edges. Target: a splat blend. Each tile samples its own family texture and the four neighbours' weights, blending over the outer 25 percent of the tile with a noise-warped edge so it is not a straight line. Rules:

- Sand to rock: sand drifts into rock gaps, 6 to 10 percent of the tile; rock edge is dark and rough.
- Sand to glint: crust breaks up over about a quarter of the tile, no hard line.
- Sand or rock to chasm: the rim and walls are inside the chasm tile (1b.6); sand drifts over the lip across 6 to 10 percent, rock keeps a rough broken lip. Chasm never borders slab.
- Rock or sand to slab: hard line. A slab is a placed object, so it has a crisp edge, chamfer and dust only.
- No visible diagonal staircase: the blend noise breaks the grid, but the logic stays tile-based.

### 3.7 Dust

One puff sprite sheet (4 frames, 64 px). Colour `#D7BC8A`, alpha 0.5 falling to 0. Used for footfalls, wheel dust, impacts and wyrm tells. Budget: 300 live particles total. The boulder destruction (1c.5) proposes two more frames, a blast and a chip, in the same atlas.

## 4. Sandwyrm-proofing

### 4.1 Rule being shown

The sim says units on rock or slab are safe and wyrms cross sand and glint only (`wyrmChecks`, spec FR-012). Structures must stand on slab, which must lie on rock. So safe means rock plus slab. The art must teach this without text. From above, safe ground is cool, dark, hard-edged and regular; unsafe ground is warm, soft, wind-rippled and irregular.

| Read    | Safe (rock, slab)                             | Unsafe (sand, glint)                 |
| ------- | --------------------------------------------- | ------------------------------------ |
| Hue     | Cool grey `#9FA7AF` slab, dark `#605850` rock | Warm `#DFBF80` sand, `#DF8020` glint |
| Surface | Flat, jointed, bolted                         | Rippled, soft                        |
| Edge    | Crisp chamfer, expansion joints               | Feathered, drifting                  |
| Light   | Higher frequency, hard shadows                | Soft, wind-shaped                    |
| Value   | Mid-dark                                      | Bright                               |

### 4.2 Bedrock slabs

Slab is cast concrete, brutalist: board-marked texture (wood-formwork grain imprinted), tie-bolt holes in a regular grid, slight honey-comb voids, a 0.04 tile chamfer. Colour `#9FA7AF`. Tiles are separated by a dark joint `#4C5258` 0.015 tile wide. A slab tile must read as one tile, so jointing is on the tile boundary. Rock under slab is not visible. Slab corner has a steel anchor plate, rust at level 2.

### 4.3 Anchored footings

Every structure footprint has, around its perimeter:

- A raised footing course: a 0.08 tile tall, 0.12 tile wide step, darker `#6B7178`, running the full perimeter. The building body sits inside it.
- Anchor bolts: every 0.5 tile, 4 per tile edge, hex heads, 0.03 tile.
- Damping pads: dark rubber/neoprene-like blocks `#2E2B28` at each corner and midspan, 0.15 by 0.15 by 0.06 tile, with a ribbed top. They are the visual answer to "vibration". Wyrms are drawn to vibration from moving units and harvesting; a structure on pads says it does not transmit. Pads show at footprints and under refinery and factory equipment.

### 4.4 Silhouette of a proofed structure

A proofed structure has a heavy, low, wide silhouette: base wider than the top, a visible footing course and a flat deck, rather than anything tall and thin. Base to height ratio at least 1:1 for the yard, refinery and factory; 2 by 2 and 1 by 1 footprints taller, up to 1:1.5. Penetrations are grouped on the leeward side (east). Tall exposed items (antennas, stacks) carry guy anchors set into the slab. Heights stay within camera readability: yard 1.4 tiles, refinery 1.2, factory 1.3, power 1.0, barracks 0.9, emplacement 1.3.

### 4.5 Ground that is almost safe

Starting yards are rock with slab, bordered by a belt of rock. The edge of a slab area that borders sand has a visible kerb. Placement preview (valid green, invalid red) is UI and is not specified here.

### 4.6 The sandwyrm

Design intent from the owner: slow ambient hazard, not an opponent. It eats units the player ignores. Every unit can outrun it. It must read as weather and geography first, animal second, never as a boss.

Data facts: class `worm`, hp 150000 (50 times the strongest unit, so it is not killable in practice), roam speed 15 and hunt speed 30 thousandths of a tile per tick (about 0.3 and 0.6 tiles per second at 20 ticks per second), devour range 1.5 tiles, roam radius 8 tiles, submerge 600 ticks (30 s). Mesh key `wyrm`.

**Real animals** it draws from, combined:

- Antlion larva (Myrmeleontidae): sand-pit ambush, a broad head with long mandibles, a soft abdomen buried in the sand.
- Lamprey: a circular oral disc ringed with concentric teeth, and a long muscular body.
- Beetle elytra and isopod plates: overlapping hard dorsal segments with a flexible pale underside.
- Sandfish skink: a smooth body adapted to swimming through sand, with a wedge snout.

It is not a snake and not a copy of any worm design in fiction. No eyes. It senses vibration. Cues: the body is segmented plate armour and the face is a radial mouth.

**Size class.** Huge for a ground creature, but slow. The exposed hump is about 3 tiles long and 1.5 tiles wide (3 tiles with the mouth open); it is a stretched ridge, not a tower. Body 12 plates. Height above the sand when travelling: 0.35 tile. When devouring the mouth disc opens to a circle 3 tiles across (twice devour range diameter 3 tiles; range 1.5 tiles is the radius), crest up to 0.9 tile. Larger than a structure footprint (3 by 3) so it feels dangerous, but it never stands up as a monster.

**Colour.** Dorsal plates `#7A6A58` (level 3 weathered, like the ground it swims in), pale ventral and mouth tissue `#B89A82`, tooth ring `#D8CDBA`. Hue sits within sand and rock values so it does not look like a unit, and it uses no faction colours.

**Geometry** (budget 1,500 triangles, one material): 12 plate segments as tapered lozenges overlapping at 25 percent; a mouth disc of 3 concentric tooth rings with 24 teeth each at the lowest LOD; skip the tail, it is below the sand.

**States readable from above.** Sim states are `idle`, `roam`, `hunt`. A devour submerges the wyrm: the entity is freed and it is absent until it resurfaces on the far side. A wyrm is only drawn while inside the player's sight (spec, fog).

| State     | Visible form                                                                                                                          | Tells                                                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Idle      | A low ridge, 0.15 tile, two or three plates, mouth closed, sand heaped around it                                                      | Faint steady ripple ring, 1.5 tile radius, 4 s period.                                                                                                           |
| Roam      | Ridge and 5 to 6 plates exposed, a clear wake line on the sand behind it (a V of displaced sand 3 tiles long)                         | Slow wake, little dust.                                                                                                                                          |
| Hunt      | Raised to 0.35 tile, 8 plates exposed, front plates tilting, wake wider and darker, dust trail                                        | Sand sheets off the plates, a rising dust plume at the leading edge. Reads as a threat to the player but moves 0.6 tile per second.                              |
| Devour    | Mouth disc opens 3 tiles across, ring teeth showing, hump up to 0.9 tile, a short collapse of sand into the mouth like an antlion pit | Large dust burst, 60 particles, then the wyrm sinks over about 1.5 s                                                                                             |
| Submerged | The entity is gone                                                                                                                    | Only a short, collapsing ripple at the last position for about 3 s, drawn as an effect on the devour event, not an entity. It stays only if the tile is visible. |
| Resurface | A bulge of sand rising on the far side, then plates                                                                                   | Wave of displaced sand, 2 s before the body appears; warning cue if the tile is within the player's sight.                                                       |

All tells are visible only inside the player's sight. The player's warning is the UI event for an approaching wyrm, not a drawn object in hidden fog.

**Never** draw a health bar, an aggression flare or a glow. A hit on it throws dust and a thin pale chip, but no big hit reaction. Level-0 and level-1 weathering do not apply to it; it is level 3.

### 4.7 Proofed against what the wyrm does

Wyrms cannot enter rock or slab, so also design the edge: a wyrm hump reaching a kerb stops against it, sand piling at the slab edge and the wake bending along it. Draw wake lines that break against a kerb.

## 5. Environment texture families

Kinds that exist in code get a family. The proposed chasm (1b) gets one too, in 5.7, because its textures are art deliverables ahead of the code.

### 5.1 Common rules

- Tile size on ground: a texture repeat covers 4 by 4 tiles (so one 512 px texture spans 4 tiles at 128 px per tile) for sand and rock; 2 by 2 tiles (1024 px) for glint and slab. All textures are seamless in both axes, power of two.
- Each family: albedo (sRGB, 512 or 1024 px), a shared normal (see 2.6, 128 px for micro) and optionally a 256 px mask for blending. No copyrighted textures: generate in Blender with procedural nodes (Noise, Voronoi, Musgrave/Wave), bake to texture.
- Tiling: no obvious repeat at the tile scale, use two scales of the same family (macro at 4 tiles, micro at 0.5 tile) blended in the shader, plus a world-space low-frequency tint noise (`+-6 percent` luminance) over the whole map.
- Adjacent tiles of the same kind must show no seams. Different kinds blend as in 3.6.

### 5.2 Sand types

Terrain code `sand` only: one tile kind in the sim. Variety is visual, picked per tile by a coordinate hash, with no sim meaning.

| Variant     | Hex (base / shade / highlight)    | Notes                                                                                                                                                           |
| ----------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open sand   | `#DFBF80` / `#C9A66C` / `#EFD7A0` | Default, fine wind ripples 0.15 tile apart, aligned north to south so crests run across the west wind (crests perpendicular to the wind). Matches `SAND_COLOR`. |
| Dune sand   | `#D9B472` / `#B9955A` / `#EBCB8E` | Larger, 0.5 tile asymmetric ripples. Used on tiles flagged by a low-frequency noise (about 20 percent of map).                                                  |
| Packed sand | `#C9A872` / `#A8895A` / `#DBC090` | Near rock and slab edges and under tracks, cracked, no ripples.                                                                                                 |
| Dust pan    | `#E4CDA0` / `#CDB387` / `#F0DEB8` | Flat, pale, polygon-cracked clay, occasional, seen near glint fields.                                                                                           |

### 5.3 Rock types

Terrain code `rock` only. Rock tiles host bases, so they are mostly flat. Two variants plus slab.

| Variant         | Hex                                                  | Notes                                                                                                |
| --------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Bedrock         | `#605850` base, `#4A443E` shade, `#7A7066` highlight | Matches `ROCK_COLOR`. Flat, layered sandstone, fine horizontal strata, windward faces frosted (2.3). |
| Scree           | `#6E6458` base, `#554C42`, `#867A6C`                 | Broken rocks on rock tile edges.                                                                     |
| Slab (concrete) | `#9FA7AF` base, `#4C5258` joint, `#B4BBC1` highlight | Matches `SLAB_COLOR`. Board-marked, joints on the tile line (4.2).                                   |

Rock props (scenery, outside tile rules): ridge outcrop pieces on rock tiles, any rock tile may carry one if it keeps the base buildable (props must not cross slab).

### 5.4 Glint field

Terrain code `glint`. Texture 1024 px for 2 by 2 tiles, 4 stage variants (3.x depletion). Cracked salt-pan polygon albedo and a crystal rosette normal. Hex per 1.2. Stage variants are channel-packed to save memory: one RGBA mask per stage in a 256 px texture.

### 5.5 Resolution and memory

Counting convention: uncompressed, RGB at 3 bytes per texel (RGBA at 4), no mip chain, 1 MB = 1,048,576 bytes. The earlier total was under about 12 MB; the amended total is 12.60 MB. A proposed cap of about 13 MB would cover it (see below).

| Line item                                                    | Size             | MB    |
| ------------------------------------------------------------ | ---------------- | ----- |
| Sand, 3 textures (open, dune, pan)                           | 3 by 512 px      | 2.25  |
| Rock, 2 textures                                             | 2 by 512 px      | 1.50  |
| Slab                                                         | 1 by 1024 px     | 3.00  |
| Glint                                                        | 1 by 1024 px     | 3.00  |
| Masks (glint stages)                                         | 4 by 256 px RGBA | 1.00  |
| Normals (shared pit normal, glint rosette)                   | 2 by 128 px      | 0.10  |
| Subtotal before this amendment                               |                  | 10.85 |
| Chasm floor and valley sediment                              | 1 by 512 px      | 0.75  |
| Chasm wall, rim and strata                                   | 1 by 512 px      | 0.75  |
| Chasm depth and AO mask (R depth, G width noise, B rim wear) | 1 by 256 px RGBA | 0.25  |
| **Total ground texture memory**                              |                  | 12.60 |

The chasm reuses the shared 128 px pit normal (2.6) and adds no normal of its own. The boulder carries its own three 512 px maps in its GLB (chapter 20), counted with models, and has no ground texture: a destroyed boulder shows the existing rock texture. Packed sand is a tint of open sand, not a fourth texture. The cap of about 13 MB (was about 12) is a proposal the owner may change; to keep 12 MB, drop the dust pan variant. Compress to a GPU format in the build step if the engine supports it.

### 5.6 Prop list and triangle budgets

All props: one material per prop type, instanced, scoped under the 5,000 and 1,500 caps. Props are scenery with no sim meaning and must never sit on a tile in a way that suggests a block, except the boulder (1c), which is meant to read as a blocker, and whose sim meaning is code's to define.

| Prop                            | Count (level 01) | Tris | Notes                                                                                 |
| ------------------------------- | ---------------- | ---- | ------------------------------------------------------------------------------------- |
| Rock outcrop, small             | 60               | 120  | Rock tile edges only. Level 3.                                                        |
| Rock outcrop, large             | 12               | 350  | Undercut pedestal (3.2).                                                              |
| Dune ridge (decal plus 2 cards) | 20               | 80   | Along map edges, not on tiles in play.                                                |
| Glint rosette cluster           | 400              | 40   | Instanced on glint tiles by stage.                                                    |
| Wreck, half-buried vehicle      | 6                | 600  | Level 3, 3.1.                                                                         |
| Boundary marker post            | 24               | 60   | Slab corners, an anchor plate and a banded post.                                      |
| Cable/pipe run                  | 10               | 150  | Between base structures, clipped to slab.                                             |
| Bone/shell wyrm remains         | 4                | 300  | A ribbed plate arc half buried, sells the wyrm's size, only on sand far from play.    |
| Slab joint kerb piece           | per slab edge    | 8    | Instanced along the slab boundary.                                                    |
| Boulder, intact                 | 12 (shared)      | 1c.3 | Proposed (1c). 1 by 1 tile, height 1.0 to 1.2, may look like a block, on a rock tile. |
| Boulder, cracked                | 12 (shared)      | 1c.3 | Swap-in for intact, counted once per place at the heaviest standing state.            |
| Boulder chunks, destruction     | 3 to 5 per place | 1c.3 | Each 0.15 to 0.4 tile, transient (2.0 s), set total in 1c.3.                          |

Total prop triangles on screen under 40,000 at once. Boulders add at most 6 in any 40 by 24 tile window, 3,360 triangles at the cracked state (1c.6).

### 5.7 Chasm texture family

Terrain kind `chasm` (proposed, 1b). Palette per 1b.3.

- Floor and sediment, 512 px, covers 4 by 4 tiles, seamless in both axes, power of two. Packed sediment with polygon dry cracks and scattered pebbles; the crack floor uses the same texture darkened by the depth mask.
- Wall, rim and strata, 512 px, seamless in both axes: horizontal strata repeating along the wall, a lit rim band and a pebble foot. The wall UV repeats once per tile along the run.
- Depth and AO mask, 256 px RGBA: R floor depth shading, G crack width noise, B rim wear, A spare.
- Shared normal: the 128 px pit normal of 2.6, no new normal.
- One material uses all three maps above; the 15 pieces of 1b.5 share it. Seamless rule as 5.1. Pieces blend to neighbours as 3.6 and 1b.6.

## 6. Shared base palette and lighting

### 6.1 Base palette

Factions must stay distinct from these. Do not use them as primary faction colours.

| Name          | Hex       | Use                |
| ------------- | --------- | ------------------ |
| Sand          | `#DFBF80` | Open ground        |
| Sand shade    | `#C9A66C` | Shadow and ripples |
| Rock          | `#605850` | Bedrock            |
| Slab          | `#9FA7AF` | Cast concrete      |
| Slab joint    | `#4C5258` | Seams              |
| Glint         | `#DF8020` | Resource           |
| Glint crystal | `#E3A24A` | Facets             |
| Refined       | `#6E6A5E` | Ingots             |
| Wyrm plate    | `#7A6A58` | Hide               |
| Rubber pad    | `#2E2B28` | Damping pads       |
| Chasm floor   | `#27221D` | Crack bottom       |
| Chasm rim     | `#8A7E70` | Lip light          |
| Fog dark      | `#1A1612` | Fog overlay        |

### 6.2 Faction separation

Existing colours: Meridian `#5b8fd1` (blue), Tessarine `#d98a2b` (amber), seat colours player `#3f9bff` and enemy `#e0392b` (`factions.json`, `seatColors.json`).

- The world is warm: sand, rock and glint sit in hues 25 to 45 degrees. A cool house colour (Meridian) separates from them by hue. Slab grey `#9FA7AF` sits near Meridian blue in value; keep Meridian accent saturation at or above 0.45 so the blue reads as paint, not concrete.
- Tessarine amber `#d98a2b` is almost the glint colour `#DF8020`. Resolved by the owner's decision, recorded in chapter 11 section 3: glint amber belongs to the world only, no Tessarine model colour is amber, orange or ochre, and `#d98a2b` is UI only.
- Seat colour (player/enemy) overlays are UI rings and team markings at the standard zone, and should be applied after the faction palette: blue and red, both cooler than the terrain. The seat blue `#3f9bff` is separate from the slab grey by saturation.
- No faction uses grey-blue `#9FA7AF` or the wyrm's browns as a main body colour.

### 6.3 Lighting and grading

- Single warm directional sun, colour `#FFE9C4`, intensity 1.0, from the south-west at about 50 degrees above the horizon, so shadows fall toward the north-east. Windward (west) faces get light and read as frosted. Hemispheric fill `#9FB4C9` (sky) over `#C9A66C` (ground bounce), intensity 0.45. No point lights except fire effects.
- Shadow side is cool and lifted, never black: minimum value about 15 percent.
- Grade: slight desaturation (about 10 percent), warm highlights, cool shadows, slight vignette 8 percent. Heat shimmer is a distortion on the far field only, off at default RTS zoom for budget. Storm warning tints the whole grade toward `#C9A66C` at 15 percent and rolls a dust haze `#D7BC8A` 0.25 alpha band along the front, which hides nothing the fog does not.
- Fog overlay colour `#1A1612`: explored at alpha 140 (about 55 percent), hidden at 255. Keep ground detail contrast under fog low so the line between known and unknown reads.
- Fire and tracers (`fireLook.ts`, `fireEffects.ts`): short, bright, pale yellow-white. Tracers 0.3 s, impacts 0.45 s. They must be the brightest thing on screen, brighter than glint sparkle.

## 7. Conflicts and open points

- **Storm direction versus one wind**: level 01 storms travel `dir` 0, 90, 225, 180. This chapter fixes the scour to a west wind (the dir 0 storm). The other storms do not rewrite weathering.
- **Glint versus Tessarine amber**: resolved by the owner's decision, recorded in chapter 11 section 3 (no amber in any Tessarine model colour). Not changed in code.
- **Glint stages are not in the code**: the render uses one flat colour for a glint tile and a tile becomes sand at 0. The four stages here need a per-tile amount passed to the renderer, which does not exist yet. Per-tile amounts are in the sim.
- **Terrain is flat vertex colour**: texture families, splat blending and decals are future work; the model-side rules do not depend on them. The chasm is the exception: its depth is geometry (1b.4), so it needs a recessed one-tile mesh per `~` tile, a render addition beyond flat quads.
- **Chasm and boulder are proposed**: row character `~` for chasm (the variant is derived from run width, not a second character), awaiting schema, sim and render work. The boulder is a prop on a rock tile, with intact and cracked standing states and a destruction animation that ends as flat rock; no row character is proposed for it, since the tile under it is plain rock. If the code side wants a map character, that is its own decision. The cracked threshold and the destruction trigger are code decisions.
- **Ground texture cap**: rises from about 12 to about 13 MB (5.5). The chasm pieces are meshes (15, 1b.5), not an atlas, and add no texture memory beyond the three chasm maps.
- **Prop size class**: `prop 1x1` is a row of chapter 00 1.2 (added with #424).
- **Wyrm presence**: a devoured wyrm is not an entity (data-model), so submerged and resurface visuals are effects tied to events, and a wyrm in hidden fog is never drawn.
- **README is "proposed"**: the GLB axes, scale and budgets are proposals pending `src/render/models.ts`.
- **Mesh kinds**: `UNIT_MESH_KINDS` has no prop or scenery kind; the prop list in 5.6, the boulder states and the chasm pieces need a render-side addition before they can ship.
