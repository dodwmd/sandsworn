# Art bible status

All Meridian vehicles below are GLBs under `public/models/meridian/units/`: `<id>.glb` (wear 100), `<id>-wear60.glb`, `<id>-wear25.glb`, `<id>-wreck.glb`. Every GLB has one material, three 512 px maps and `COLOR_0` (R TEAM, G wear). Tris are low poly per state (wear 100 / 60 / 25 / wreck, cap 1,500).

| Id                    | Faction  | Status                       | PR   | GLB id                  | Tris (100 / 60 / 25 / wreck)  | Notes                                                                                                                                                                   |
| --------------------- | -------- | ---------------------------- | ---- | ----------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| harvester             | Meridian | ACCEPTED (owner, 2026-12-30) | n/a  | `harvester`             | 1,386 / 1,376 / 1,292 / 1,106 | Realism pass, 3 hopper fills. Open: TEAM share probably below 8-12% (measure on pixels), cool blue cast in greys, soft 512 px bake.                                     |
| medium-tank           | Meridian | merged                       | #382 | `medium-tank`           | 1,366 / 1,324 / 1,118 / 930   | TEAM 7.5 to 11.4% at wear 100. Cleanup and TEAM headroom: #391.                                                                                                         |
| meridian-bulwark-tank | Meridian | merged                       | #385 | `meridian-bulwark-tank` | 1,330 / 1,320 / 1,230 / 1,064 | TEAM on the turret only (owner decision), 12.2 to 12.5% by pixels (3.5 to 4.1% by area). Wreck turret lift and check naming: #406.                                      |
| lifter                | Meridian | merged                       | #384 | `lifter`                | 1,398 / 1,378 / 1,296 / 986   | z 0 at the leg pad soles, 512 px. TEAM 12.6% rear, 11.0% mean at wear 100. Check should call `dead_entries()`: #407.                                                    |
| artillery             | Meridian | merged                       | #392 | `artillery`             | 1,292 / 1,292 / 1,250 / 1,132 | Stowed pose, firing by node transforms. TEAM mean 8.9 to 9.0% in every state. Anchor parenting and wreck barrel tip: #408.                                              |
| scout-buggy           | Meridian | merged                       | #393 | `scout-buggy`           | 1,080 / 1,054 / 934 / 824     | 3 TEAM islands. TEAM mean 14.5% at wear 100 (above the 10-14% band, accepted by the owner under the pixel metric), rear 8.5%. Contact faces and barrel-axis gate: #409. |

Heavy vehicles and the lifter: node counts are in the PR bodies. State counts are four for every id (wear 100, 60, 25, wreck).

## Open backlog

- Render: GLB loader with procedural fallback (#372), TEAM-mask and wear shader (#373).
- Seats: four seat colours (#374).
- Tooling: assets lint and pyflakes in `make quality` (#375), GLB size reduction (#376), parameterised paint and bake modules (#387), one generic GLB check (#390).
- Art follow-ups: #391 (medium tank), #406 (Bulwark), #407 (lifter), #408 (artillery), #409 (scout buggy).

## Next batches

1. Infantry: Rifle Squad and Rampart Guard. Both need a walk-cycle bake (limbs as loose parts, chapter 00 C7).
2. Eight Meridian structures: yard, power, refinery, barracks, factory, emplacement, slab-works, bastion-battery.
3. Tessarine units and structures.

Method: `20-model-recipe.md`. Specs: `00-scale-and-zones.md`, `01-world-layer.md`, `10-meridian.md`.
