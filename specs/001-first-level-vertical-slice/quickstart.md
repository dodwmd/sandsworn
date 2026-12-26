# Quickstart / Validation Guide

## Prerequisites
- Enter the dev shell: `direnv allow` (or `nix-shell`). Provides Node, pnpm, Blender and tools.
- `make setup`

## Commands
- `make run`: run at the printed local URL.
- `make test`: run unit, integration and data tests.
- `make quality`: typecheck, lint, format, dependency, dead-code and duplication checks.
- `make build`: typecheck and production build.

## Validation scenarios
1. **Full flow (spec US1, US5)**: open the app, choose each faction, read the briefing, play to victory and to defeat; debrief appears and progress persists after reload.
2. **Concrete rule (US2)**: try slab on sand (rejected), slab on rock (accepted), structure on bare rock (rejected), on slab (accepted).
3. **Wyrm (US3)**: send a harvester onto sand near a wyrm (devoured), rock (safe), lifter pickup (saved); warning shows beforehand.
4. **Factions (US4)**: compare build menus; each faction shows 3+ unique entries.
5. **Controls (US6)**: box select, move, attack, minimap click, camera pan/zoom.
6. **AI (US7)**: stay idle for 10 minutes; enemy builds and attacks.
7. **Determinism (SC-008)** (after T021): `make test ARGS="tests/integration/replay.test.ts"` replays a seed and command log twice with equal hashes.
8. **Data-only extension (SC-007)**: the test level in `tests/data` loads and runs with no sim edits.
