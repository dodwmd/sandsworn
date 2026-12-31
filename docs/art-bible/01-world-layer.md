# Art Bible 01: World Layer

Scope: everything shared by all houses. Terrain, glint, glass-storm weathering, sand erosion, sandwyrm-proofing, the sandwyrm, environment texture families, base palette and lighting. Faction chapters build on this and must not contradict it.

Tone: scarcity, heat, protective gear, function over decoration. Nothing here is ornament. Every surface shows what the weather has done to it and what someone did to survive that.

All references are real: aeolian sandblasting and fulgurite/desert-glass formation, barchan and linear dune morphology, desert logistics, open-pit and borehole mining rigs, brutalist cast concrete, antlion larvae, lampreys, sand skinks and beetle elytra. No existing game, film, book or fan design is a source.

## 0. Pipeline facts the modeller must respect

Taken from `assets/README.md` and the code.

- 1 Blender unit = 1 tile. glTF export with +Y up. Blender +X is east, Blender +Y is north (render -z), so a model's west face is Blender -X.
- One material per model (instancing). Max texture 512 px per model. Embedded in the GLB.
- Budgets: about 1,500 triangles per unit, 5,000 per structure.
- Terrain today is one flat quad per tile coloured per vertex. The kinds that exist in code are exactly `sand`, `rock`, `glint` plus the boolean `slab` layer (`src/render/terrainData.ts`, `src/data/schema.ts`). Map rows use `.` sand, `#` rock, `g` glint. This chapter defines nothing for a terrain kind that does not exist. Dunes, ridges and cliffs are props or shader effects over those tiles, not new tile kinds.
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
- Rock or sand to slab: hard line. A slab is a placed object, so it has a crisp edge, chamfer and dust only.
- No visible diagonal staircase: the blend noise breaks the grid, but the logic stays tile-based.

### 3.7 Dust

One puff sprite sheet (4 frames, 64 px). Colour `#D7BC8A`, alpha 0.5 falling to 0. Used for footfalls, wheel dust, impacts and wyrm tells. Budget: 300 live particles total.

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

A proofed structure has a heavy, low, wide silhouette: base wider than the top, a visible footing course and a flat deck, rather than anything tall and thin. Base to height ratio at least 1:1 for the yard, refinery and factory; 2 by 2 and 1 by 1 footprints taller, up to 1:1.5. Penetrations are grouped on the leeward side (east). Tall exposed items (antennas, stacks) carry guy anchors set into the slab. Heights stay within camera readability: yard 1.4 tiles, refinery 1.2, factory 1.3, power 1.0, barracks 0.9, emplacement 0.7.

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

Only kinds that exist in code get a family.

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

Total ground texture memory under about 12 MB: sand (2 variants plus pan) 3 by 512 px, rock 2 by 512 px, slab 1 by 1024 px, glint 1 by 1024 px, masks 4 by 256 px, normals 2 by 128 px. Compress to a GPU format in the build step if the engine supports it.

### 5.6 Prop list and triangle budgets

All props: one material per prop type, instanced, scoped under the 5,000 and 1,500 caps. Props are scenery with no sim meaning and must never sit on a tile in a way that suggests a block.

| Prop                            | Count (level 01) | Tris | Notes                                                                              |
| ------------------------------- | ---------------- | ---- | ---------------------------------------------------------------------------------- |
| Rock outcrop, small             | 60               | 120  | Rock tile edges only. Level 3.                                                     |
| Rock outcrop, large             | 12               | 350  | Undercut pedestal (3.2).                                                           |
| Dune ridge (decal plus 2 cards) | 20               | 80   | Along map edges, not on tiles in play.                                             |
| Glint rosette cluster           | 400              | 40   | Instanced on glint tiles by stage.                                                 |
| Wreck, half-buried vehicle      | 6                | 600  | Level 3, 3.1.                                                                      |
| Boundary marker post            | 24               | 60   | Slab corners, an anchor plate and a banded post.                                   |
| Cable/pipe run                  | 10               | 150  | Between base structures, clipped to slab.                                          |
| Bone/shell wyrm remains         | 4                | 300  | A ribbed plate arc half buried, sells the wyrm's size, only on sand far from play. |
| Slab joint kerb piece           | per slab edge    | 8    | Instanced along the slab boundary.                                                 |

Total prop triangles on screen under 40,000 at once.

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
| Fog dark      | `#1A1612` | Fog overlay        |

### 6.2 Faction separation

Existing colours: Meridian `#5b8fd1` (blue), Tessarine `#d98a2b` (amber), seat colours player `#3f9bff` and enemy `#e0392b` (`factions.json`, `seatColors.json`).

- The world is warm: sand, rock and glint sit in hues 25 to 45 degrees. A cool house colour (Meridian) separates from them by hue. Slab grey `#9FA7AF` sits near Meridian blue in value; keep Meridian accent saturation at or above 0.45 so the blue reads as paint, not concrete.
- Tessarine amber `#d98a2b` is almost the glint colour `#DF8020`. This is a real clash. Keep Tessarine's amber to small accent patches and cloth, never to large panels, and keep glint's cool sparkle and crust pattern as the discriminator. Recommend a faction-chapter decision (see Conflicts).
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
- **Glint versus Tessarine amber**: `#DF8020` against `#d98a2b` is nearly the same hue and value. Needs a decision by whoever owns the faction chapter, or a hue change of glint. Not changed in code.
- **Glint stages are not in the code**: the render uses one flat colour for a glint tile and a tile becomes sand at 0. The four stages here need a per-tile amount passed to the renderer, which does not exist yet. Per-tile amounts are in the sim.
- **Terrain is flat vertex colour**: texture families, splat blending and decals are future work; the model-side rules do not depend on them.
- **Wyrm presence**: a devoured wyrm is not an entity (data-model), so submerged and resurface visuals are effects tied to events, and a wyrm in hidden fog is never drawn.
- **README is "proposed"**: the GLB axes, scale and budgets are proposals pending `src/render/models.ts`.
- **Mesh kinds**: `UNIT_MESH_KINDS` has no prop or scenery kind; the prop list in 5.6 needs a render-side addition before it can ship.
