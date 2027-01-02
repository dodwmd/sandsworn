# Art bible status

All Meridian vehicles below are GLBs under `public/models/meridian/units/`: `<id>.glb` (wear 100), `<id>-wear60.glb`, `<id>-wear25.glb`, `<id>-wreck.glb`. Every GLB has one material, three 512 px maps and `COLOR_0` (R TEAM, G wear). Tris are low poly per state (wear 100 / 60 / 25 / wreck, cap 1,500).

| Id                    | Faction  | Status                       | PR   | GLB id                  | Tris (100 / 60 / 25 / wreck)  | Notes                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------- | -------- | ---------------------------- | ---- | ----------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| harvester             | Meridian | ACCEPTED (owner, 2026-12-30) | #359 | `harvester`             | 1,386 / 1,376 / 1,292 / 1,106 | Realism pass, 3 hopper fills. Open: TEAM share probably below 8-12% (measure on pixels), cool blue cast in greys, soft 512 px bake.                                                                                                                                                                                                                                                                                  |
| medium-tank           | Meridian | merged                       | #382 | `medium-tank`           | 1,366 / 1,324 / 1,118 / 930   | TEAM at wear 100, 22 tiles (2.3 metric): rear view 11.3%, mean of the six measured azimuths 9.1%, lowest 8.1%; 8-azimuth mean not measured (7.5% is the 48-tile figure). Open owner decision and cleanup: #391.                                                                                                                                                                                                      |
| meridian-bulwark-tank | Meridian | merged                       | #385 | `meridian-bulwark-tank` | 1,330 / 1,320 / 1,230 / 1,064 | TEAM on the turret only. Owner decision on #385: "pixel share from the RTS camera is about 13-15%, inside the target". 12.2 to 12.5% by pixels, above the 8-12% heavy band, accepted there; 3.5 to 4.1% by area. Wreck turret lift and check naming: #406.                                                                                                                                                           |
| lifter                | Meridian | merged                       | #384 | `lifter`                | 1,398 / 1,378 / 1,296 / 986   | z 0 at the leg pad soles, 512 px. TEAM 12.6% rear, 11.0% mean at wear 100. Check should call `dead_entries()`: #407.                                                                                                                                                                                                                                                                                                 |
| artillery             | Meridian | merged                       | #392 | `artillery`             | 1,292 / 1,292 / 1,250 / 1,132 | Stowed pose, firing by node transforms. TEAM mean 8.9 to 9.0% in every state. Anchor parenting and wreck barrel tip: #408.                                                                                                                                                                                                                                                                                           |
| scout-buggy           | Meridian | merged                       | #393 | `scout-buggy`           | 1,080 / 1,054 / 934 / 824     | 3 TEAM islands. TEAM mean 14.5% at wear 100 and 15.5% at wear 60 (above the 10-14% band), rear view 8.5% and 9.1% (below it): open, owner decision pending. Wear gap 0.09, under the 0.10 rule: #412. Contact faces and barrel-axis gate: #409.                                                                                                                                                                      |
| factory               | Meridian | in review (structure)        | #499 | `factory`               | 972 / 962 / 866 / 666         | Structure medium, GLBs under `public/models/meridian/structures/`. Gate leaves part sideways (not a 0.3 tile lift, see chapter 10 D). Side stair built to the eave without a rail (68 tris of 140). Not built: skin delta (chevron frame, gantry hook part, pennant), pending chapter 00 2.6 and chapter 10 E2. East roof section sags onto its walls at wear 25. TEAM at 22 tiles, wear 100: rear 11.6%, mean 9.3%. |

State counts are four for every id (wear 100, 60, 25, wreck). Node counts are in the PR bodies.

## Owner decisions

Decided: TEAM share is the pixel share at the RTS camera (#388); the area-share finding on #393 was resolved by the owner; the Bulwark zone stays on the turret only (#385).

Decided (2027-01-01): the chapter 11 value split (at least 40% of the surface at luminance 0.35 or higher, frame under 0.07, mid at most 25%) is measured on the base albedo before baked AO is multiplied in; the Tessarine infantry is gated on the camera-visible area only, not the textured area; the chapter 20 packing keeps the 45% AO multiply for every model and the ORM map carries the occlusion. Reason: with AO applied the ridge skiff palette gives 23.1% light at wear 100 against 66.0% before AO. The harvester (#542) passes with AO (45.7% light at wear 100, with canvas tyres) and the infantry (#553) passes with AO on the visible weighting (57.2, 54.1 and 51.1% at wear 100, 60 and 25) but fails its textured weighting (31.0% at wear 100). Chapter 11 section 3 and E4, chapter 20 section 1, issue #560.

Open, owner decision pending:

- Tessarine harvester (#542): the balloon tyres (about 18% of the visible surface) are painted bleached canvas to pass the split. Chapter 11 does not say whether wheels may carry the skin value (chapter 00 2.5 only keeps the TEAM zone off tyres), so this is undecided: allow canvas tyres, or require dark tyres and the split met elsewhere.
- Value split TEAM area: the ridge skiff check (#541) leaves TEAM triangles out (a triangle with one non-TEAM corner counts as skin), while the harvester check (#542) and the infantry check (#553) count them; decide whether TEAM area stays out of the measurement.
- Value split visibility: one camera-visible definition for every model. #541 applies no visibility test, #542 drops the hidden patch and faces with normal z at -0.2 or below, #553 weights by the area seen from 16 azimuths at 30 and 45 degrees.
- Value split states: which wear states the rule gates. #542 gates wear 100 only; #553 gates wear 100, 60 and 25.
- Value split wreck: the wreck is outside the split (chapter 11 section 5 governs it). #541 and #542 gate only the wreck TEAM stub luminance; #553 has a surface band (at most 10% at 0.35 or higher, at least 60% under 0.10), proposed for every model.
- Scout buggy: wear 100 mean 14.5% and wear 60 mean 15.5% above the 10-14% band, rear view 8.5% and 9.1% below it.
- Medium tank: the six measured azimuths are inside 8-12%. Open: the 8-azimuth mean (not measured) and the 48-tile 7.5% (not a 2.3 gate) (#391).
- Island rule deviations (#412): harvester 4 islands, medium tank 4 islands (limit is main area plus two further islands).
- Scout buggy wear gap 0.09 at wear 100 and 60, under the 0.10 rule (#412).
- Judgement calls: the island rule (main area plus at most two further islands, a mirrored or symmetric set is one), and gating the wear 60 mean as well (the owner named only the rear view and the azimuth mean).
- Light vehicle texture size 512 px (P).
- Flier altitude is the pad-sole height with no offset (P).

## Open backlog

- Render: GLB loader with procedural fallback (#372), TEAM-mask and wear shader (#373).
- Seats: four seat colours (#374).
- Tooling: assets lint and pyflakes in `make quality` (#375), GLB size reduction (#376), parameterised paint and bake modules (#387), one generic GLB check (#390).
- Art follow-ups: #391 (medium tank), #406 (Bulwark), #407 (lifter), #408 (artillery), #409 (scout buggy), #411 (node hierarchy retrofit), #412 (TEAM rule conformance).
- Proposals awaiting owner and code: chasm tile kind with row `~`, boulder as a prop that ends as flat rock with no row character, ground texture cap raised from about 12 to about 13 MB (chapter 01 sections 1b, 1c, 5.5), and a `prop 1x1` size class row for chapter 00 1.2 and the export tooling, which #424 must add (chapter 01 1c.3).
- Assets: Blender 5.2 cannot import the harvester GLB (#389).

## Next batches

1. Infantry: Rifle Squad and Rampart Guard. Both need a walk-cycle bake (limbs as loose parts, chapter 00 C7).
2. Eight Meridian structures, each a full Meridian model with no neutral base (chapter 00 2.6): yard, power, refinery, barracks, factory, emplacement, slab-works, bastion-battery.
3. Tessarine units and structures (design chapter `11-tessarine.md` landed, #503).
4. Terrain textures: sand, rock, slab and the shared pit normal (#414), glint field (#415).
5. Chasm and destructible boulder, proposed in chapter 01 sections 1b and 1c (#422), awaiting code: chasm textures and pieces (#423), boulder model, states and destruction frames (#424), RTS-camera preview sheet (#425). The boulder ends as flat rock with no lasting rubble, so #424 and #425 plan no rubble decal.

Method: `20-model-recipe.md`. Specs: `00-scale-and-zones.md`, `01-world-layer.md`, `10-meridian.md`, `11-tessarine.md`.
