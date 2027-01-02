---
name: "add-level"
description: "Add a level to the bundled game data: levels/, story/, content.ts registration and the tests that pin level ids. Use when an issue adds a level."
---

# Add a level

Content recipe for collections in CLAUDE.md. Write the failing `tests/data` case first.

1. Pick a free id. `tests/data/extensionContent.ts` uses `level-02` and `level-03` as fixture ids for `tests/data/extension.test.ts`, so a real level with either fails there with duplicate story ids. Use a later id, or move the fixture ids.
   The fixture also assumes the bundle has one level: `extendedContent` keeps only the first level but all bundled story, so any added level leaves unknown-level story. Make it map every bundled level the way it maps the first (pin the enemy faction, add `storyRefs` and story beats for the extra house), and add the new id to the level ids that `tests/data/extension.test.ts` expects. Refs #647.
2. `src/data/levels/level-<id>.json`: copy the shape of `src/data/levels/level-01.json`: map, starting units and structures, glint fields, enemy plan, the required `objective` texts, and `storyRefs`. `src/data/schema.ts` and the `*Checks.ts` files in `src/data` define and cross-check it.
3. `src/data/story/level-<id>.json`: an array with a briefing, a debrief-win and a debrief-lose entry per faction (`id`, `levelId`, `factionId`, `kind`, `title`, `speaker`, `paragraphs`). List all six ids in the level's `storyRefs`.
4. `src/data/content.ts`: import both files, then `levels: [level01, levelNew]` and `story: [...story01, ...storyNew]`.
5. `tests/data/bundledContent.test.ts` pins the level ids: update it. Add `tests/data` cases for the level, modelled on `tests/data/level-01.test.ts` and `tests/data/story-level-01.test.ts`.
6. `make test ARGS="tests/data/bundledContent.test.ts"`, the other data files, then `make test-changed`.

`src/main.ts` and `src/worker/simFactory.ts` pass `rawGameContent` to `loadGameData`, so they need no change. A third house cannot be added by data alone: the `opposite` enemy rule needs exactly one other house (`src/data/enemyPlan.ts`, #602). When golden tests move, follow the `golden-update` skill.
