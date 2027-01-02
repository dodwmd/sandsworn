# Tasks: First Level Vertical Slice

**Input**: [Design documents](./) — plan.md, spec.md, research.md, data-model.md, contracts/
**Tests**: Required. Constitution IV: sim rule tests written first, seen failing, headless.
**Format**: `- [ ] T### [P?] [US?] Description with path` — [P] = parallelizable.

## Phase 1: Setup

- [x] T001 Create `package.json` with pnpm deps and scripts
- [x] T002 [P] Create `tsconfig.json`, `vite.config.ts` (Vitest included)
- [x] T003 [P] Create `index.html` and `src/main.ts` stub
- [x] T004 [P] Import-boundary and no-nondeterminism tests in `tests/unit/purityLint.test.ts` and `tests/unit/layerRules.test.ts`
- [x] T005 Install dependencies; `pnpm test` and `pnpm typecheck` run

## Phase 2: Foundational (blocks all stories)

- [x] T006 [P] PRNG tests `tests/unit/rng.test.ts`
- [x] T007 [P] mulberry32 in `src/sim/rng.ts`
- [x] T008 [P] Fixed-point tests (mul, div, sqrt, lerp, determinism) in `tests/unit/fixed.test.ts`
- [x] T009 Implement 16.16 fixed-point helpers in `src/sim/fixed.ts`
- [x] T010 [P] Zod schemas for FactionDef, StructureDef, UnitDef, WeaponDef, LevelDef, StoryBeat, StormDef in `src/data/schema.ts`, citing data-model.md `StructureDef.function`, `UnitDef.class`, `StoryBeat.kind`, `Tile.terrain`
- [x] T011 Failing loader tests (unique ids, cross-refs, faction can build refinery/production/turret, story coverage) in `tests/data/loader.test.ts`
- [x] T012 Implement `src/data/loader.ts`
- [x] T013 [P] Grid on typed arrays (terrain Uint8, glint Int32, slab Uint8) tests+impl: update `tests/unit/terrain.test.ts`, `src/sim/terrain.ts`
- [x] T014 [P] Failing entity-store tests (alloc/free/generation, flat typed arrays, iteration order) in `tests/unit/entities.test.ts`
- [x] T015 Implement `src/sim/world.ts` (entity store, players, tick, rngState) (the level-to-entities adapter `src/sim/levelWorld.ts` is done, #137: one yard per seat, starting slabs, supplies; wyrms from `level.wyrms` are spawned by `src/sim/wyrm/wyrmSpawn.ts`, #184; level-defined starting units are done, #224: `startingUnits` in the level, resolved per house by role and spawned beside each yard before the wyrms; level-defined starting structures are done, #262: `startingStructures` in the level, validated by the loader and spawned after each yard, level-01 starts both seats with a power plant and a refinery)
- [x] T016 [P] Failing spatial-hash tests (insert, radius query, determinism) in `tests/unit/spatial.test.ts`
- [x] T017 Implement `src/sim/spatial.ts`
- [x] T018 [P] Failing command queue tests in `tests/unit/commands.test.ts`
- [x] T019 Implement `src/sim/commands.ts` and `src/sim/tick.ts` (`Sim` class: submit, step, snapshot) (command queue capped at 1024 with a tooManyCommands rejection; #160)
- [x] T020 [P] Failing A* tests (typed grid, fixed-point costs) and implement `src/sim/pathfinding.ts` (existing float A* tests kept as base)
- [x] T020a [P] Replace the A* open list with a typed binary heap `src/sim/nodeHeap.ts` (tests in `tests/unit/nodeHeap.test.ts`, `tests/unit/pathfindingHeap.test.ts`)
- [x] T021 [P] Failing determinism/replay test (record commands, replay, compare hash) in `tests/integration/replay.test.ts`
- [x] T022 Implement `src/sim/hash.ts` and make T021 pass
- [x] T023 [P] Web worker host `src/worker/sim.worker.ts` + `src/game/simClient.ts` with message protocol (contracts/sim-api.md) and snapshot interpolation tests in `tests/unit/interp.test.ts` (control message for pause, resume and speed done in #136; per-snapshot `hud` record with supplies, power and the viewer's production queue, exposed by `SimClient.hud` and `onHud`, done in #226)

## Phase 3: US1 Complete level loop (P1) 🎯 MVP

**Independent Test**: scripted sim scenario builds, harvests, trains, destroys enemy yard → victory; loses yard → defeat.

- [x] T024 [P] [US1] Author `src/data/structures.json`, `src/data/units.json` (infantry, scout buggy, medium tank, artillery, harvester, lifter, sandwyrm) for both factions
- [x] T025 [P] [US1] Failing economy tests (mine, capacity, unload→credits, depletion, loaded loss) `tests/unit/economy.test.ts`
- [x] T026 [P] [US1] Failing production+power tests (queue, progress, pause, low power slows, prerequisites, cancel) `tests/unit/production.test.ts`
- [x] T027 [P] [US1] Failing combat tests (range, cooldown, damage types, rock-paper-scissors from data) `tests/unit/combat.test.ts`
- [x] T028 [P] [US1] Failing movement/orders tests (move, attack, attack-move, stop, hold, avoidance) `tests/unit/orders.test.ts`
- [x] T029 [P] [US1] Failing victory/defeat tests `tests/unit/victory.test.ts`
- [x] T030 [US1] Implement `src/sim/orders.ts`, `avoidance.ts` (with `movement.ts`, `goals.ts`, `deadlock.ts`, `orderState.ts`, `pathStore.ts`, `unitSpeeds.ts`, `footprints.ts`)
- [x] T031 [US1] Implement `src/sim/economy.ts` (`installEconomy` installed in the game systems and harvesters auto-started, #164; faction `harvestRate` in #165; idle-harvester event in #157)
- [x] T032 [US1] Implement `src/sim/production.ts`, `power.ts` (cite data-model.md `StructureDef.power`, `UnitDef.producedBy`)
- [x] T033 [US1] Implement `src/sim/combat.ts` (with `combatTable.ts`, `combatReach.ts`, `footprintBox.ts`, `targetSearch.ts`, `battle.ts`; damage rounding in `damage.ts`, issue #24; attack pursuit tracked in #196)
- [x] T034 [US1] Implement `src/sim/victory.ts` (issue #24)
- [x] T035 [US1] Author `src/data/levels/level-01.json` (96x96 map, rock start, glint fields, enemy start; storm schedule, wyrm `warningRange` 20 tiles and balance tests in issue #55; the level wyrms are spawned at world creation, issue #184)
- [x] T036 [US1] Integration test full scenario `tests/integration/level01.test.ts`
- [x] T037 [P] [US1] Instanced placeholder meshes `src/render/meshes.ts` (faction-colored) and baked vertex-animated infantry `src/render/infantry.ts`
- [x] T038 [P] [US1] Terrain mesh `src/render/terrain.ts`
- [x] T039 [US1] Scene and snapshot sync in `src/render/scene.ts`; loop in `src/render/loop.ts`; interpolation in `src/game/interp.ts` (scene, loop and frame clock mounted by #116 in `src/render/loop.ts` and `src/render/frameClock.ts`; snapshot to render rows adapter with wire owner 255 mapped to neutral via ownerFromWire in `src/game/snapshotRender.ts` by #142; snapshots fed from the SimClient through SnapshotBuffer and the adapter into the entity layer, moving flags derived from position change, by #156; fog overlay mesh painted from the snapshot vis by #147, the minimap reads the same vis in `src/game/battleMinimap.ts`; per-def meshes and footprint-sized structures from the snapshot def column through the optional `mesh` key on each def, resolved in `src/game/shapeResolver.ts`, by #171)
- [x] T040 [US1] HUD: credits, available, power, queue `src/ui/hudPanel.ts` (the mounted read-only HUD); sidebar build buttons `src/ui/sidebar.ts` (kept for the build list, #228/#229); result screen with restart `src/ui/result.ts` (the data feed is the snapshot `hud` record, #226; mounting the HUD is #227; unit production buttons, queue cancel and rejection notices in the mounted HUD are #228; unit production moved onto the selected producer structure's panel, with its own queue and per-item cancel, and the global unit list removed in #353)

## Phase 4: US2 Concrete placement (P1)

- [x] T041 [P] [US2] Failing placement tests (slab rock/sand, footprint coverage, structure cost, occupied) `tests/unit/placement.test.ts` (structure cost only; slab cost moved to T042)
- [x] T042 [US2] Implement `src/sim/placement.ts`; starting slabs in level data (rule portion done; `startingSlabs` schema, loader rock check and level-01 slabs done in #92; `rules.slabCost` and the `placeSlab` handler `src/sim/production-slab.ts` done in #301)
- [x] T043 [P] [US2] Placement ghost `src/render/ghost.ts`; mode wiring `src/ui/placement.ts` (mounted in the battle by #229: Structures list from `src/game/structureItems.ts`, ghost mesh `src/render/ghostLayer.ts`, validity from the sim's `canPlaceStructure` through `src/game/placementArea.ts`, click flow in `src/game/placementControl.ts`; slab placement is the last row of the Structures panel, `src/game/slabItem.ts`, repeated clicks with the same ghost, #301; the render redraws slabs placed in play through `src/game/slabLedger.ts`, #247; the ghost and the sim now share `judgePlacement` (`src/sim/placementJudge.ts`) with a per-tile colouring and a reason beside the cursor (`src/game/placementReason.ts`, `src/ui/placementLabel.ts`), and a slab drag lays one tile per cell with a cost readout (`src/game/slabPaint.ts`), #321)

## Phase 5: US3 Sandwyrms and lifters (P1)

- [x] T044 [P] [US3] Failing vibration tests `tests/unit/vibration.test.ts`
- [x] T045 [P] [US3] Failing wyrm tests (roam, hunt, sand-only, devour, safe on rock/slab, warning, determinism) `tests/unit/wyrm.test.ts` (done in #70; wyrmWarning and the devour cooldown in #166)
- [x] T046 [P] [US3] Failing lifter tests `tests/unit/lifter.test.ts` (done, #71)
- [x] T047 [US3] Implement `src/sim/wyrm/vibration.ts`, `wyrm.ts`, `lifter.ts` (vibration.ts, wyrm.ts and the wyrmWarning and movement vibration emission done, #70 and #166; harvesting and weapon vibration join with the economy and combat systems; lifter.ts done, #71)
- [ ] T048 [P] [US3] Wyrm render `src/render/wyrm.ts`; warning UI `src/ui/alerts.ts`; lifter commands `src/ui/commands.ts` (lifter commands in src/ui/commands.ts done; the wyrm alert models in src/ui/alerts.ts and src/ui/wyrmAlerts.ts are models only: consumption #598, mounting #599; src/render/wyrm.ts pending)
- [ ] T079 [P] [US3] Minimap ping for the wyrm sign `src/ui/minimapPing.ts`, drawn by `src/ui/minimap.ts` (models only; consumption #598, mounting #599)

## Phase 6: US6 RTS controls (P1)

- [x] T049 [P] [US6] RTS camera (pan, zoom, rotate, bounds) `src/render/camera.ts` (north-up default orientation settled in #94)
- [x] T050 [P] [US6] Picking `src/render/picking.ts`
- [x] T051 [US6] Click/box selection, orders (move, attack, attack-move, stop, hold) `src/ui/selection.ts`, `src/ui/commands.ts` (selection set helpers in src/ui/selection.ts and order translation in src/ui/commands.ts done; pointer, box, shift/ctrl, right-click orders, X stop and minimap click done in #117 against injected ports and mounted in the battle view with a minimap canvas in src/game/battleControls.ts; hold on H, attack-move on F then a left click with KeyA staying camera pan, and the idle harvester key on the period added by #328; lifter pickup and drop by right click with Meta for a plain move added by #562; selection rings, a selection panel, a destination marker and refinery right-click for harvesters added by #295)
- [x] T052 [P] [US6] Minimap with fog `src/ui/minimap.ts`
- [x] T053 [US6] Playwright smoke steps `tests/ui/controls.md`

## Phase 7: US4 Two factions (P2)

- [x] T054 [US4] Author `src/data/factions.json`, with Meridian Combine (slow, armoured) and Tessarine Clans (fast, cheap, light) rosters and unique entries (3+ each)
- [x] T055 [US4] Test asymmetry and both can win `tests/integration/factions.test.ts`
- [x] T056 [US4] Faction select screen `src/ui/faction-select.ts`; sidebar filtered by faction in `src/ui/buildMenu.ts`, tests in `tests/ui/buildMenu.test.ts`

## Phase 8: US5 Story (P2)

- [x] T057 [P] [US5] Original story JSON `src/data/story/level-01.json`
- [x] T058 [P] [US5] Failing progress tests `tests/unit/progress.dom.test.ts`; implement `src/game/progress.ts`
- [x] T059 [US5] Title, briefing, debrief screens `src/ui/screens.ts`; app state machine `src/game/app.ts` (screens mounted from `src/main.ts` via `src/game/bootstrap.ts` and `src/game/presenter.ts`)

## Phase 9: US7 Enemy AI (P2)

- [x] T060 [P] [US7] Failing AI tests (build order, harvesters, waves, command-only) `tests/unit/ai-*.test.ts`
- [x] T061 [US7] Implement `src/ai/enemy.ts`; enemy config in level data (wave launch and enemyConfigFromLevel done; the AI runs in the game loop through `src/sim/enemy/enemyAi.ts`, #143; enemy supplies decided: the enemy starts with level startingSupplies, no field, #92; the opposite house resolved by `resolveEnemyFaction` in the battle host, #180; the AI lays slabs for a build-order structure with no site, #569)
- [x] T062 [US7] Integration test idle player gets attacked `tests/integration/ai-attack.test.ts`

## Phase 10: US8 Glass storms (P2)

- [x] T063 [P] [US8] Failing storm tests (warning timer, damage in open, shelter near structure/rock) `tests/unit/storm.test.ts`, `tests/unit/storm-system.test.ts`
- [x] T064 [US8] Implement `src/sim/storm.ts`, `src/sim/stormSystem.ts`; storm schedule in level data (storm.ts and the sim storm system done; `storms: StormDef[]` in the level schema done, #92; StormDef to StormSchedule conversion, bounds on the storm fields and installation in installGameSystems done, issue #163; level-01 schedule authored in issue #55: four storms, dirs east, south, north-west, west)
- [ ] T065 [P] [US8] Storm render + countdown UI `src/render/storm.ts`, `src/ui/alerts.ts` (storm countdown model in src/ui/alerts.ts done; the countdown strip and the in-storm selection line are shown by `src/game/stormNotice.ts` through `src/game/battleHud.ts` (#570); src/render/storm.ts and audio playback of the `storm-warning` cue pending)

## Phase 11: US9 Fog of war (P2)

- [x] T066 [P] [US9] Failing fog tests (visible, explored dim, hidden, AI obeys) `tests/unit/fog.test.ts`, `tests/unit/fog-system.test.ts`
- [x] T067 [US9] Implement `src/sim/fog.ts`
- [x] T068 [P] [US9] Fog overlay `src/render/fog.ts`; hide enemies in fog in snapshot (render/fog.ts, the sim fog system and the fog-filtered worker snapshot with its vis grid are done; the snapshot vis drives the fog overlay mesh `src/render/fogLayer.ts` through `src/game/visPresenter.ts` by #147, and the battle minimap in `src/game/battleMinimap.ts` fogs itself from the same vis, neutral entities drawn when visible)
- [x] T075 [P] [US9] Wyrms hidden unless in the player's sight, fliers see furthest: `tests/unit/fogSnapshotWyrm.test.ts`, `tests/unit/sightData.test.ts`, lifter sight 11000 in `src/data/units.json` (#216)
- [x] T076 [P] [US9] Per-player snapshot events and wyrm warning without the hidden wyrm's tile: `src/sim/eventRelevance.ts`, `tests/unit/eventRelevance.test.ts`, `tests/unit/snapshotEvents.test.ts`, `tests/unit/snapshotEventsLive.test.ts`; sight test compares whole tiles (#289)
- [x] T077 [P] [US9] Glint depletion drawn and mouse tip (#339): fog-aware per-tile glint amounts in the snapshot (`src/worker/glintMemory.ts`), amount-shaded terrain and sand at zero (`src/game/glintLedger.ts`, `src/render/terrainData.ts`), tip content and DOM (`src/game/tipContent.ts`, `src/game/hoverTip.ts`, `src/ui/mouseTip.ts`, placed clear of the HUD by `src/ui/tipPlacement.ts`), one drawn-part-box pixel picker for the tip and both clicks (`src/game/entityPick.ts`, `src/game/pixelTargets.ts`, #349): `tests/integration/glint-depletion-render.test.ts`, `tests/unit/tipContent.test.ts`, `tests/unit/entityPick.dom.test.ts`, `tests/unit/pixelTargets.dom.test.ts`, `tests/smoke/glintTip.ts`, `tests/smoke/glintPixels.ts`, full mining smoke (#361): `tests/smoke/glintMined.ts`, `tests/smoke/miningPlan.ts`, `tests/smoke/harvesterPick.ts`, `tests/smoke/miningRun.ts`, `tests/smoke/freshBattle.ts`, `tests/smoke/journey.ts`, `tests/smoke/minedGround.ts`, `tests/smoke/groundGrid.ts`, `tests/smoke/simTicks.ts`, the event recording in `tests/smoke/commandWire.ts`, `tests/unit/smokeMiningPlan.test.ts`

- [x] T078 [P] [US9] Wyrm sand disturbance (#217, FR-013 advance warning): `src/sim/disturbance.ts`, `src/sim/wyrm/wyrmDisturbance.ts`, `src/sim/disturbanceView.ts`, snapshot `disturbance` field, `tests/unit/wyrmDisturbance.test.ts`

## Phase 12: Polish

- [ ] T069 [P] `assets/README.md` Blender→GLB pipeline and `src/render/models.ts` GLB loading with procedural fallback (assets/README.md exists; `src/render/models.ts` pending)
- [x] T070 [P] Data-only extension test `tests/data/extension.test.ts` (SC-007)
- [ ] T071 Performance gate: 300 units at 60 fps; profile and fix (SC-006) (sim benchmark harness in tests/perf and `make bench` done; 60 fps frame-rate gate pending)
- [x] T072 [P] Procedural audio cues `src/ui/audio.ts`
- [ ] T073 Run quickstart.md scenarios, fix gaps
- [x] T074 [P] Top-level `README.md`

## Dependencies

Setup → Foundational → US1 (MVP) → US2, US3, US6 → US4, US5, US7, US8, US9 → Polish. Within a story: tests, sim, then render/UI.
