# Art bible 00: scale, size classes and team-colour zones

Status: proposed. Values marked (P) are proposals; the rest are read from the code or data. Sources: `assets/README.md`, `src/data/*.json`, `src/render/meshes.ts`, `entityBatch.ts`, `infantry.ts`, `cameraMath.ts`, `cameraFootprint.ts`.

## 0. What the renderer does today (facts the rules rest on)

| Fact                                                                                                                                                                                                                                                 | Source                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Every unit and structure is a procedural box mesh, one thin-instanced `Mesh` per shape key (`mesh` or `mesh-WxH`). No GLB loader yet.                                                                                                                | `meshes.ts`, `entityBatch.ts`         |
| Seat colour is a per-instance RGBA (`ColorInstanceKind`) applied to the WHOLE mesh. Seats: `player #3f9bff`, `enemy #e0392b`; neutral (owner -1) is grey 0.6.                                                                                        | `seatColors.json`, `meshes.ts`        |
| No material or texture code exists. Instances have identity rotation (no facing), y = 0 (no flier altitude).                                                                                                                                         | `entityBatch.ts`                      |
| Camera: ArcRotate, `beta = TILT = 60 deg from vertical`, so the camera looks DOWN at 30 deg above the horizon, not top-down. Zoom (radius) 14 to 48 tiles, start 22, default fov (Babylon 0.8 rad, P). The camera can rotate, so every side is seen. | `cameraMath.ts`, `cameraFootprint.ts` |
| Approx screen scale at 1080 px tall: near (14) 90 px/tile, start (22) 58, mid (31) 41, far (48) 27. Horizontal surfaces are foreshortened x0.5, vertical surfaces x0.87.                                                                             | derived                               |
| Units: sight, range, speed in 1/1000 tile. Footprints are whole tiles. Structure mesh is built at footprint size: slab `-0.5..0.5` times w and h, centre = footprint centre (`shapeCentre`).                                                         | `units.json`, `meshes.ts`             |
| Infantry walk is 8 baked frames of 4 limb boxes (2 legs, 2 arms) pivoting at limb top.                                                                                                                                                               | `infantry.ts`, `meshes.ts`            |

## 1. Scale chart

### 1.1 Global rules

- 1 tile = 1 Blender unit (README). Unit-mesh origin at base centre (x, y centre of footprint, z = 0 on the ground). Structure origin at footprint centre on the ground (matches `shapeCentre`).
- Structure model is authored AT its footprint: X = w, Y = h tiles, including the 0.1 tile concrete slab (`SLAB_HEIGHT`) that runs edge to edge. Walls inset 0.05 to 0.10 tile.
- Forward axis: author facing Blender `+Y` (decided, conflict C1; README agrees).
- Apply all transforms, scale 1.0, no armature, no lights/cameras, one material, texture maps per section 1.2 (a baked model carries base, normal and ORM on one atlas), vertex colours kept (needed for the team mask, section 2).
- Scale is deliberately compressed per class, so metres-per-tile differs by class. Never compare sizes across classes in metres; compare in tiles.

### 1.2 Class table

Bounding box is L (forward) x W x H in tiles, the class envelope; section 1.3 gives each id its exact target.

| Class                       | Envelope L x W x H (tiles)                | Real-world height anchor                            | m per tile | Tris (target / hard max) | Texture    | Materials | Pivot                                                                                                                           | Min readable feature         |
| --------------------------- | ----------------------------------------- | --------------------------------------------------- | ---------- | ------------------------ | ---------- | --------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| infantry                    | 0.45-0.60 x 0.35-0.45 x 0.85-0.95         | 1.8 m standing figure = 0.9 tile                    | 2.0        | 600 / 1,000              | 128 px     | 1         | between feet, z 0; limbs as separate loose parts for the baked walk (arms pivot at shoulder, legs at hip)                       | 0.12 tile (3 px at far zoom) |
| light vehicle               | 1.0-1.1 x 0.65-0.75 x 0.50-0.60           | roll-cage / cab top 2.0 m = 0.57 tile               | 3.5        | 1,000 / 1,500            | 512 px (P) | 1         | centre of wheelbase and track, wheels touch z 0                                                                                 | 0.15 tile                    |
| heavy vehicle               | 1.6-1.9 x 0.9-1.1 x 0.65-0.90             | hull top 2.5 m = 0.5 tile; top of turret 3.2 m      | 5.0        | 1,300 / 1,500            | 512 px     | 1         | centre of hull footprint, tracks/wheels touch z 0                                                                               | 0.15 tile                    |
| flier                       | 1.3-1.5 x 1.7-1.9 x 0.40-0.55             | cargo crane / helicopter body height 3 m = 0.5 tile | 6.0        | 1,300 / 1,500            | 512 px     | 1         | centre of mass in plan, z 0 = soles of the landing-leg pads in the landed pose; prow +Y (altitude is set by code, not baked in) | 0.15 tile                    |
| wyrm                        | 3.0 x 1.2 x 0.9 (surfaced part only)      | arch of back 4.5 m = 0.9 tile                       | 5.0        | 1,300 / 1,500            | 256 px     | 1         | centre of surfaced arch, z 0 = sand level; the lower body is NOT modelled                                                       | 0.20 tile                    |
| prop 1x1 (boulder)          | 0.95-1.0 x 0.95-1.0 x 1.0-1.2             | block-like rock, taller than infantry               | 6.0        | 600 / 1,000              | 512 px     | 1         | footprint centre, z 0 = ground; neutral, no TEAM zone                                                                           | 0.10 tile                    |
| structure small (1x1)       | 1.0 x 1.0 x 0.9-1.5                       | storey 3 m = 0.5 tile                               | 6.0        | 1,000 / 1,500            | 256 px     | 1         | footprint centre, slab underside z 0                                                                                            | 0.10 tile                    |
| structure medium (2x2, 3x2) | footprint x 0.6-1.4 (roof), stacks to 1.6 | storey 3 m = 0.5 tile                               | 6.0        | 3,000 / 3,500            | 512 px     | 1         | footprint centre, slab underside z 0                                                                                            | 0.10 tile                    |
| structure large (3x3)       | 3.0 x 3.0 x 1.2-1.9                       | storey 3 m = 0.5 tile                               | 6.0        | 4,500 / 5,000            | 512 px     | 1         | footprint centre, slab underside z 0                                                                                            | 0.10 tile                    |

Texture column: shipped Meridian vehicles and fliers carry three 512 px maps (base, normal, ORM), so 512 px is the contract for heavy vehicle and flier, and for light vehicle (P) until the owner confirms it (the scout buggy ships 512 px); the loader can mip down. Infantry, wyrm and small structures keep the listed size until a model ships.

Flier base convention (shipped lifter): z 0 is the soles of the landing-leg pads, not the belly. The belly sits 0.16 to 0.20 tile above z 0, so code sets flight altitude as the height of the pad soles above the ground, with no pad-to-belly offset (judgement call, owner to confirm). The prow faces Blender `+Y`.

Notes.

- Tris are counted after Apply Modifiers, triangulated. Unit hard max 1,500 and structure hard max 5,000 are the README budgets; all targets sit under them (300 units on screen, FR-030).
- Minimum feature: smallest detail that must stay visible at the far zoom (27 px/tile). A 4 px detail is 0.15 tile; detail below the minimum goes in the texture, not geometry. Relief (panel steps, ribs) at least 0.04 tile deep or it is texture.
- Silhouette rule: the model must read by outline at far zoom from at least 3 of 4 rotations; no part thinner than the minimum feature unless it is a gun barrel (min 0.06 tile, allowed).
- Structures: windows, doors and vents are texture only, except one door/bay opening on each production building, 0.3 tile wide.

### 1.3 Every id to a class and an exact target box (L x W x H tiles; structures X x Y x H)

Units (`src/data/units.json`):

| id                      | Mesh kind today | Class         | Target box         | Notes                                                      |
| ----------------------- | --------------- | ------------- | ------------------ | ---------------------------------------------------------- |
| infantry                | infantry        | infantry      | 0.48 x 0.40 x 0.90 | the common rifleman, bareheaded-neutral silhouette         |
| meridian-rampart-guard  | infantry        | infantry      | 0.50 x 0.45 x 0.92 | hp 180: bulkier, slab armour, body shield                  |
| tessarine-gale-marksman | infantry        | infantry      | 0.60 x 0.35 x 0.90 | hp 70, speed 90: slim, long rifle sets the L               |
| scout-buggy             | buggy           | light vehicle | 1.00 x 0.70 x 0.55 | speed 180                                                  |
| tessarine-ridge-skiff   | buggy           | light vehicle | 1.10 x 0.70 x 0.50 | speed 240: lowest and lightest; skids and sail, not wheels |
| medium-tank             | tank            | heavy vehicle | 1.80 x 1.00 x 0.65 | hull 1.3 long, gun adds 0.5                                |
| meridian-bulwark-tank   | tank            | heavy vehicle | 1.90 x 1.10 x 0.75 | hp 1100: wider, taller, thicker plates                     |
| artillery               | artillery       | heavy vehicle | 1.60 x 0.90 x 0.75 | range 12 tiles: long barrel at rest                        |
| harvester               | harvester       | heavy vehicle | 1.60 x 1.10 x 0.90 | the largest ground unit, cap 500                           |
| lifter                  | lifter          | flier         | 1.40 x 1.80 x 0.50 | lift 1: carries a harvester, so open underside             |
| sandwyrm                | wyrm            | wyrm          | 3.00 x 1.20 x 0.90 | surfaced arch only (devourRange 1.5 tiles); roamSpeed 15   |

Structures (`src/data/structures.json`; footprint w x h = X x Y):

| id                       | Mesh kind | Footprint | Class  | Target box X x Y x H                                            |
| ------------------------ | --------- | --------- | ------ | --------------------------------------------------------------- |
| yard                     | yard      | 3x3       | large  | 3.0 x 3.0 x 1.4                                                 |
| power                    | power     | 2x2       | medium | 2.0 x 2.0 x 1.0                                                 |
| refinery                 | refinery  | 3x2       | medium | 3.0 x 2.0 x 1.2                                                 |
| barracks                 | barracks  | 2x2       | medium | 2.0 x 2.0 x 0.9                                                 |
| factory                  | factory   | 3x2       | medium | 3.0 x 2.0 x 1.5                                                 |
| emplacement              | turret    | 1x1       | small  | 1.0 x 1.0 x 1.3                                                 |
| meridian-slab-works      | factory   | 3x2       | medium | 3.0 x 2.0 x 1.6 (heavier, cast-slab walls)                      |
| meridian-bastion-battery | turret    | 2x2       | medium | 2.0 x 2.0 x 1.4                                                 |
| tessarine-caravan-post   | barracks  | 2x2       | medium | 2.0 x 2.0 x 0.9 (tent/awning roof)                              |
| tessarine-dust-sail      | power     | 2x2       | medium | 2.0 x 2.0 x 1.6 (tallest part is the sail mast; mass stays low) |

A model may be up to 5% under a target on any axis, never over the footprint on X/Y.

### 1.4 Ruler-check rule (run before every export)

1. In Blender add the reference figure: a 1.8 m human proxy (box 0.45 x 0.25 x 1.8 m) scaled to the class m-per-tile: height = 1.8 / m-per-tile tiles (infantry 0.90, light vehicle 0.51, heavy vehicle and wyrm 0.36, flier and structures 0.30). Put it beside the model at the origin.
2. Check the anchor: the table's height anchor must match (a door must clear the figure: structure door opening >= 0.37 tile; a vehicle cab roll-cage must be about 1.1 to 1.2 x figure; infantry must equal the figure, 0.90).
3. Check the bounding box (N panel Dimensions, after Apply Scale) against section 1.3 within 5% and the origin on the base centre.
4. Compare to the class neighbours: infantry head is lower than a light-vehicle roofline; a heavy vehicle is longer than a light vehicle by at least 0.6 tile; the harvester is the biggest unit; a structure of footprint w x h fills its footprint.
5. Delete the figure, run the tri count, then export. Record the five numbers (box, tris, texture, material count, m-per-tile) in the .blend text block `CHECK`.

## 2. Team-colour zones

### 2.1 Mechanism: vertex-colour mask, one material

Choice: the red channel of the mesh vertex colour (`COLOR_0`) is the TEAM mask (1 = recolourable, 0 = not). Green channel is reserved for a wear/damage mask (rules 2.4). Blue is unused (keep 0).

Why not the alternatives:

- A separate `TEAM` material slot makes two submeshes/materials per model, which breaks the README one-material-per-model instancing rule and doubles draw calls.
- A texture mask needs a second texture sample plus unique UVs for the zone; the vertex mask is free and costs no texture memory. The cost is that mask edges are per-vertex, so the artist must cut a hard edge loop (split vertices, no gradient) at every zone boundary. Zones are panels, so this is natural.
- Alpha-based colour keying in the texture clashes with texture compression and filtering.

Texture rule: inside the zone the albedo is a neutral grey luminance map (mean 0.60, matching `NEUTRAL_COLOR`, range 0.45 to 0.75 for panel lines, scratches and dust). Outside the zone the albedo is the normal painted colour.

Required code change (note only, do not implement here): the current instance colour tints the whole mesh. The GLB path needs a material plugin / node material with `out = mix(albedo, luminance(albedo) / 0.6 * seatTint, vertexMask.r)`, and the instance colour must no longer multiply the non-mask area. The batch loader must keep `COLOR_0`. Procedural placeholders have no mask, so they stay all-zone (current behaviour).

### 2.2 Seats and colours

Seats go up to 4. The two existing colours stay; two are added. Proposed (P) values were chosen for hue spread and different lightness; they have not been run through a CVD simulator in this pass, so run protan/deutan/tritan checks (target CIEDE2000 >= 25 between any two seats and >= 20 against sand and rock) before the values are locked.

| Seat     | Name       | Hex                | Approx L* | Why                                                                                    |
| -------- | ---------- | ------------------ | --------- | -------------------------------------------------------------------------------------- |
| 0 player | blue       | #3f9bff (existing) | 62        | cool, far from every sand hue                                                          |
| 1 enemy  | red        | #e0392b (existing) | 50        | warm, darker than blue                                                                 |
| 2 (P)    | teal-green | #19c79a            | 71        | lightest, green-cyan; far from sand (yellow-orange) and from blue by lightness and hue |
| 3 (P)    | magenta    | #e04fb8            | 58        | reddish purple, a different CVD axis than red; keeps off sand                          |

Ground and terrain colours to avoid for seat tints: sand (ochre/tan), rock (brown-grey), glint (golden). Yellow, orange and brown are not seat colours. Neutral owner (-1): grey 0.6, which is also the unpainted zone value.

Code note: `seatColors.json` and its zod schema are `strictObject({player, enemy})`, `SEATS` is `["player","enemy"]` and `FACTION_PALETTE` has two entries; seats 2 and 3 need a schema, `SEATS` and palette extension (the `owner % length` fallback would silently reuse colours otherwise).

### 2.3 Zone size and placement

Measurement (decided by the owner, issues #388, PR #385 and PR #393): the zone share is the pixel share of the model at the real RTS camera, not a surface-area share.

- Camera: 30 degrees above the horizon, looking along +Y from -Y (the rear view, azimuth 0; azimuth 180 is the front), perspective at 1080p pixel density (shipped checks: 0.8 rad vertical FOV, 22 tiles away).
- Render: a flat TEAM-mask pass (mask R above 0.5 is TEAM, everything else is model, no lighting, no ground, nothing else in the frame), or the same result by ray cast or software raster of the GLB triangles with `COLOR_0` R. Share = TEAM pixels / model pixels. Ground and background pixels are never counted.
- Report the rear view (azimuth 0) and the mean over eight azimuths (0, 45, ... 315) for every wear state. The band below is checked on the wear 100 and wear 60 mean and on the rear view; a deviation is recorded in the model PR and in STATUS and needs an owner decision.
- Surface area (faces with normal z above -0.2, mask R = 1) may be reported as a sanity figure only. It never gates: the Bulwark tank zone is 3.5 to 4.1% by area and 12.2% by pixels at wear 100.
- Reference tools: `assets/src/meridian/meridian_bulwark_tank_check.py --team <glb>` (raster of the committed GLB) and the `team_share` / `only=team` path of each model's render script.

| Class            | Zone % (pixel share, see above) | Placement rule                                                                                                                                 |
| ---------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| infantry         | 12-18%                          | on the upper body, both front and back: cloth mantle/cape, backpack cover, headwrap. Minimum patch 0.12 x 0.12 tile                            |
| light vehicle    | 10-14%                          | hood and door/side panels on BOTH flanks plus roof panel; mirrored (or the surviving part, see survival below)                                 |
| heavy vehicle    | 8-12%                           | turret/upper-structure sloped plates, plus side skirts or armour boxes only if they survive (see survival below); never on the hull front only |
| flier            | 10-14%                          | the outer rim of the lift ducts, both sides (shipped: a sloped lip ring on each lift housing, plus a small deck plate and stern plate)         |
| wyrm             | 0%                              | no team zone (neutral hazard)                                                                                                                  |
| structure small  | 10-14%                          | roof or upper band all four sides                                                                                                              |
| structure medium | 8-12%                           | a continuous band under the roof edge on all four sides, plus roof panel (or awning/sail)                                                      |
| structure large  | 6-10%                           | roof band all four sides plus banner/gate panels (large mass, so a smaller share still reads)                                                  |

Hard rules for every zone:

- ONE connected recolour area per model for the main zone, plus repeat patches so it survives any camera rotation. All patches use the same mask. The patches together are bounded by the island rule (last bullet below), not by a separate 2% area cap. Every island must still follow the thickness and size rules. Gates are the rear view and the 8-azimuth mean above; there is no per-azimuth minimum.
- Placement follows survival: a vehicle zone may sit on the part that stays on the model through every wear state instead of the 2.7 spot or the class row of the table above, when the listed part is destroyed first. The Bulwark tank zone is the turret body only (roof and both sloped flanks), because the skirts are lost first (owner decision, PR #385). The 2.7 row is then the shipped placement.
- Camera is oblique (30 deg elevation, all rotations): put the zone on faces whose normal is at least 30 deg above horizontal AND on vertical faces on at least two opposite sides. Horizontal roofs alone are foreshortened to half; a zone only on the roof reads weakly.
- Zone is a contiguous, simply shaped patch: no stripes thinner than 0.10 tile. At most 3 islands in total: the main area plus at most two further islands, and a mirrored or symmetric set (a pair, or four on the corners) counts as one island. Shipped (connected TEAM components per GLB, wear 100): Bulwark 1; lifter 3 (four lip rings as one set, deck plate, stern plate); artillery 3 (shield roof, upper shield plate, cheek pair); scout buggy 3 (bonnet, roll-bar cap, door pair). Deviations: harvester 4 (cab roof, door pair, lid patch, rear plate) and medium tank 4 (turret wedge, stowage pair, two hatch quads), follow-up #412.
- Zone must be visible within the model's silhouette outline at far zoom, at least 0.25 tile across on units (about 7 px) and 0.30 tile on structures.
- Never put the zone on tracks, wheels, tyres, gun barrels, glass or the underside.
- Zone neutral value: albedo luminance 0.60 (see 2.1). Unowned units and structures show grey.

### 2.4 Survival under damage and wear overlays

No damage overlay exists in the renderer today. Rules so one can be added without touching art:

- Wear, scratches, dust and soot in the zone are luminance only (multiply, never hue or desaturation); keep zone albedo greyscale.
- Wear stays within +-25% of the 0.60 mean in the zone. A battle-damage overlay is also multiplicative and uses the G channel of the vertex colour as its mask, and it must leave at least 40% of the zone area at >= 50% of its original luminance.
- No decal or burn may be authored over the zone texture; decals go outside it.
- Zone edges are hard-edged so wear does not blur the colour boundary.

### 2.5 Team colour versus faction identity

|            | Team colour                                                                   | Faction identity                                                |
| ---------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Varies by  | seat (up to 4)                                                                | house (`meridian`, `tessarine`)                                 |
| Source     | `seatColors`                                                                  | `factions.json` (`color` #5b8fd1 / #d98a2b; `playStyle`)        |
| Carried by | the TEAM zone only                                                            | silhouette, materials, trim palette (full model per house, 2.6) |
| Rule       | the same two houses may meet at any seat; a seat colour never implies a house | never uses saturated seat hues outside the zone                 |

Faction palette outside the zone (P): Meridian: cast-concrete grey, gunmetal, bone-white trim; hard rectilinear chamfered panels, slab walls (brutalist concrete). Tessarine: sun-bleached canvas, rope, bare steel and dark rust-brown trim (chapter 11); curved sails, awnings, lashings (dhow and tent). Outside the TEAM zone no pixel may exceed saturation 0.45 at value >= 0.5 within 30 deg of a seat hue (blue, red, teal, magenta), so team colour stays the only loud colour.

### 2.6 Common ids: a full model per house

Common ids (`infantry`, `scout-buggy`, `medium-tank`, `artillery`, `harvester`, `lifter`, and the shared structures `yard`, `power`, `refinery`, `barracks`, `factory`, `emplacement`) are used by both houses, and each house gets its own full model of every common id on the same box, pivots, node names, TEAM placement and class tri budget (owner decision; Tessarine in chapter 11). The skin delta cap below applies only where a faction deliberately shares a model (none now). A shared-model skin delta may change at most:

| Allowed                               | Budget                                                                        |
| ------------------------------------- | ----------------------------------------------------------------------------- |
| Flag or pennant (decal or tiny panel) | <= 2% of visible surface                                                      |
| Trim colour (outside the zone)        | <= 8% of visible surface                                                      |
| ONE small added part                  | <= 80 tris, <= 0.20 tile in any dimension, <= 3% of side-view silhouette area |
| Total changed texture area            | <= 15% of the texture                                                         |

Forbidden in a delta: the TEAM zone, the bounding box, the pivot, mesh topology of the base model, material count, any change to the silhouette of more than 5%. Same UVs and same tri count. Faction-only ids (`meridian-*`, `tessarine-*`) are full models and are exempt; they must still follow the class table.

Code note: each faction ships its own GLB per id under `public/models/<faction>/<units|structures>/<id>.glb` (assets/README.md, Naming convention), so a shared-model skin delta, where one is ever used, is a texture change inside that faction's file, with the same UVs and tri count as the base. Per-faction full models settle that there is no shared base model; how the loader maps a def id and faction to a path is still open (no loader exists yet).

### 2.7 Per-id zone placement (all ids)

| id                       | Zone % | Where                                                                                                                    |
| ------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------ |
| infantry                 | 14     | shoulder mantle and backpack cover, front chest flap                                                                     |
| meridian-rampart-guard   | 12     | the face of the body shield (both sides: front slab and rear slab)                                                       |
| tessarine-gale-marksman  | 14     | neck cloth of the sun shade and the cloak pinned at one shoulder                                                         |
| scout-buggy              | 12     | bonnet, both door panels (one mirrored island), roll-bar cap; 3 islands                                                  |
| tessarine-ridge-skiff    | 14     | the sail panel (double sided) and both sponson sides                                                                     |
| medium-tank              | 10     | turret roof wedge, a small box on each stowage node at the turret rear corners, one quad on each hatch (4 islands, #412) |
| meridian-bulwark-tank    | 9      | turret body only (roof and both sloped flanks); skirts go first                                                          |
| artillery                | 9      | shield roof and upper shield plate, plus the cradle cheek plates (both sides)                                            |
| harvester                | 10     | cab roof, both hopper side doors, a lid patch and the rear plate (4 islands, #412)                                       |
| lifter                   | 12     | sloped lip ring on each of the four lift housings, deck plate and stern plate                                            |
| sandwyrm                 | 0      | none; neutral, never recoloured                                                                                          |
| yard                     | 7      | roof band all sides, two gate banner panels                                                                              |
| power                    | 10     | collar band under the roof and the top cap                                                                               |
| refinery                 | 9      | roof band and the silo cap                                                                                               |
| barracks                 | 10     | roof band all sides, door canopy                                                                                         |
| factory                  | 9      | roof band and the lifting-bay gate frame                                                                                 |
| emplacement              | 12     | upper cap and the gun shield                                                                                             |
| meridian-slab-works      | 8      | roof band all sides, gate frame                                                                                          |
| meridian-bastion-battery | 10     | upper band of the turret ring and the cap                                                                                |
| tessarine-caravan-post   | 12     | awning top panels (all four sides)                                                                                       |
| tessarine-dust-sail      | 12     | the sail cloth and the mast cap                                                                                          |

### 2.7b Node hierarchy and pivots (the rule for every new vehicle and flier)

- Parts are parented to the part that moves them (barrel, mantlet, hatches and smoke anchors under the turret; barrel and shield under the cradle; body-group parts under `body` on the scout buggy). Wheels, rotors and tracks stay where their motion needs them.
- Anchors (`anchor_*`, `smoke_*`) are children of the part they sit on and move with it through every damage transform.
- The node pivot is the real joint (axle centre, hinge, trunnion, hub, hip). The pivot is transformed together with its part in every damage state, so each pivot keeps its distance to the part's vertices.
- Damage is one cumulative table of node rotations and offsets per part, keyed by state. No value shrinks or flips from wear 100 to the wreck, a lost part stays lost and a hinge on a gone part is rejected. Animated parts are built at rest and carry damage as node transform, so animation stacks on top.
- `anchor_muzzle` is the barrel tip and a child of the barrel (or gun) node. The muzzle flash starts at the anchor; game code adds no offset.
- Recoil moves the barrel node along its local -Y (glTF local +Z). The node is turned so its local axis is the barrel axis (within 1 degree). Fire poses are node transforms, never exported geometry. Turret turns by node rotation and sweeps 360 degrees clear of the hull.
- Other nodes keep identity rotation except nodes that carry the geometry's own tilt (the shared export gate measures the box of a rotated node).

Shipped exceptions (committed GLBs, PR #410 QA rounds 1 and 2). The scout buggy follows the rule. Anchors at the scene root, not under their part: medium tank `anchor_dust_L/R`, `anchor_exhaust_L/R`, `smoke_engine`, `smoke_track`, `smoke_turret`; Bulwark `anchor_dust_L/R`, `anchor_exhaust_L/R`, `smoke_engine`, `smoke_glacis`; artillery `anchor_exhaust`, `anchor_spade_dust`, `smoke_bin`, `smoke_cradle`, `smoke_hull`. `anchor_muzzle` is a child of the barrel in the medium tank, the Bulwark and the artillery (artillery wreck: it hangs under `artillery_barrel_tip` at the root, #408). The Bulwark `smoke_turret` is a child of the turret. The harvester and lifter trees are completely flat in every state (no node has children), so all their anchors sit at the root. Retrofit for the medium tank, Bulwark, lifter and harvester: #411. Scout buggy contact faces and barrel axis: #409.

### 2.8 Originality guard for the setting

Mood: scarcity, heat, protective gear, function over decoration. Reference real-world sources only: desert logistics trucks and water tankers, open-pit mining rigs, dhows and Bedouin tents (sails, awnings, lashings), brutalist concrete, beetle and isopod armour for plating and the wyrm. Do NOT design: flapping-wing aircraft, tube-recycling body suits, or a giant toothed-circle-mouth worm. The lifter is a ducted-fan heavy-lift frame (cargo drone / crane helicopter). The wyrm is a segmented, banded carapace arch with lateral mandible plates, like a giant armoured isopod, not a smooth ringed worm.

## 3. Modeller checklist

1. Class from section 1.3 chosen; target box matches within 5%; ruler check done (1.4).
2. 1 tile = 1 unit; transforms applied; origin base centre; structure authored at footprint size; facing per C1.
3. Tris under the class target; no n-gons (triangulate); no feature under the class minimum.
4. One material, embedded; texture size per class (128/256/512 px) with one atlas; a baked model carries three maps of that size (base colour, tangent normal, ORM); every shipped vehicle and flier uses 512 px; no armature (infantry limbs as loose parts).
5. Vertex colours: R = TEAM mask, hard-split edges; G = wear mask; B = 0. Zone size and placement per 2.3 and 2.7.
6. Zone albedo greyscale at luminance 0.60 mean; no saturated seat hues outside it (2.5).
7. Silhouette reads at the far zoom from three of four rotations; zone visible in each.
8. A common id is this faction's own full model (2.6); a skin delta applies only to a deliberately shared model, within the 2.6 budget and the same UVs.
9. Wear and damage are luminance only; no decals on the zone.
10. Original work only; no traced or imported assets; record author and licence beside the .blend.

## 4. Conflicts and open items found in the code

- C1 Forward axis: RESOLVED, `+Y` forward in Blender (README and chapters 01 and 10 follow it). Original problem: README said `-Y`. The glTF exporter turns that into glTF `+Z`, but Babylon's glTF loader (left-handed conversion) flips it to Babylon `-Z`, while the placeholders point forward along Babylon `+Z` (tank barrel at z up to 1.0). Also no instance has a rotation today, so facing is not used. The `+Y` choice still needs a loader test when `src/render/models.ts` lands.
- C2 RESOLVED for file layout: models are per faction (`public/models/<faction>/...`). Still true in code: the game applies the SEAT colour, not a faction colour (`FACTION_PALETTE` is misnamed; it is indexed by owner, not by house). The skin delta mechanism is moot: each house ships its own full model (2.6). Open: the loader mapping of def id and faction to a path.
- C3 Whole-mesh instance tint contradicts a "zone only" recolour; needs the mask shader (2.1).
- C4 Camera is 30 deg above horizon, not top-down; zone placement rules assume the real angle.
- C5 Seat schema, `SEATS` and palette are hard-limited to two seats.
- C6 `factions.json` colours: Meridian `#5b8fd1` is close to player-seat blue `#3f9bff`, Tessarine `#d98a2b` is close to sand and near the enemy red; if the UI shows faction colour on the map, it will confuse. Keep faction colour out of the 3D model.
- C7 Infantry walk is baked from procedural limb boxes (`INFANTRY_LIMBS`, `VERTICES_PER_BOX`) and the placeholder infantry height is 0.98 tile; a GLB infantry needs its own bake path from loose limb parts, and is sized 0.90 here.
- C8 Mesh kinds share geometry across ids (`buggy` for scout-buggy and ridge-skiff, `tank` for medium and bulwark, `infantry` for three ids, `turret` for 1x1 and 2x2). Per-id GLBs per README naming remove this; the footprint-keyed structure batches still apply.
- C9 No flier altitude and no unit rotation exist; the lifter pivot z = 0 is the leg pad soles (belly about 0.16 to 0.20 above), altitude is code and is the height of the pad soles above the ground, with no pad-to-belly offset (see 1.2).
