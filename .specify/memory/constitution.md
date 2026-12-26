# Sandsworn Constitution
<!-- Working title; the game's final name is an open item. -->

## Core Principles

### I. Original IP & Legal Safety (NON-NEGOTIABLE)
The game is inspired by the themes of a desert world: a precious mineral, giant sand predators,
rival powers. It MUST use original names, factions, characters, art, music and story text.
No copyrighted assets, book text, or trademarked names may be shipped. Placeholder art and audio
MUST be procedurally generated or original.

### II. Data-Driven Content & Balance
Factions, units, structures, tech requirements, costs, build times, stats, levels and story beats
MUST live in JSON data files validated by schema, never hard-coded in logic. Adding a level or
faction MUST require data additions and at most small, isolated code changes.

### III. Deterministic Simulation, Strictly Separate From Rendering
The simulation runs at a fixed 20 ticks per second in a web worker, with a seeded PRNG, integer or
fixed-point maths (no floating-point results that depend on frame rate or platform), and no
wall-clock time. It never reads from the renderer. The renderer only draws snapshots and
interpolates. The same seed plus the same command list MUST produce the same state hash.

### IV. Test-First, Headless (NON-NEGOTIABLE)
Every simulation rule (movement, combat, economy, build queues, placement, worms, storms) has
automated Vitest tests that run headless, written first and seen to fail before implementation.
A replay test runs a recorded command list and checks the final state hash. Rendering and UI are
smoke-tested instead.

### V. Asymmetric Factions
Each faction MUST have distinct structures, units and play style, not reskins. The Meridian
Combine (industrial: slow, heavily armoured) and the Tessarine Clans (nomads: fast, cheap, light)
are the two slice factions. Balance is tuned through data only. Every faction MUST be able to
complete every level.

### VI. Playable at Every Step, Vertical Slice First
Each feature ends with something runnable, using placeholder art if needed. One complete level
MUST be finished before breadth work (more levels, more factions).

### VII. Performance Budget
60 fps with 300 units on screen on a mid-range laptop. A feature that breaks the budget is not
done. Design for it: entities in flat typed arrays, a spatial grid for range and target queries,
instanced meshes for vehicles and structures, baked vertex animation for infantry (no per-unit
skeletons), modest infantry counts.

### VIII. Simplicity & Open Tooling
TypeScript + Babylon.js + Vite, running entirely in the browser with no backend, accounts, or
multiplayer until single-player skirmish is fun. Prefer few dependencies and plain, readable
TypeScript. Models are glTF/GLB authored in open-source tools (Blender, Krita, GIMP, Inkscape,
LMMS, Audacity); placeholder meshes are generated in code until real ones exist. The dev
environment is reproducible through `shell.nix` and `.envrc` (NixOS). UI is HTML/CSS overlaid on
the canvas. New dependencies and abstractions MUST be justified against YAGNI.

## Gameplay Pillars

- Glint (a crystalline mineral from dry seabeds) is the economy: harvesters mine it and deliver to
  refineries, fields deplete, and credits pay for structures and troops.
- Sandworms roam open sand, are drawn by vibration, and devour units and harvesters on sand. Units
  are safe on rock or concrete, or when lifted off by a carrier aircraft. Worms MUST be a readable,
  fair threat with warning.
- Glass storms cross the map on a visible warning timer and damage units caught in the open. Units
  next to structures or on rocky terrain are sheltered.
- Expansion: structures and turrets are built only on concrete slabs, which are laid only on rock.
  Structures need power; low power slows production.
- Fog of war: unexplored areas hidden, explored areas outside unit vision dimmed.
- Campaign: levels form a story arc in which the player's character progresses.

## Development Workflow

- Work follows Spec Kit: constitution, specify, plan, tasks, implement.
- `src/sim` and `src/ai` contain no browser, DOM, Babylon, or render/UI imports (enforced by a test).
- Every change MUST pass type-checking and the test suite before it is considered done.
- Commits contain only files related to the change at hand.

## Governance

This constitution supersedes other practices. Amendments require a documented rationale and a
version bump: MAJOR for removed or redefined principles, MINOR for added principles or
materially expanded guidance, PATCH for clarifications. Plans and reviews MUST check compliance
with these principles, and any complexity beyond them MUST be justified in the plan.

**Version**: 1.2.0 | **Ratified**: 2026-12-26 | **Last Amended**: 2026-12-26
