---
name: "add-level"
description: "Add a level to the bundled game data: levels/, story/, content.ts registration and the tests that pin level ids. Use when an issue adds a level."
---

# Add a level

Content recipe for collections in CLAUDE.md. Write the failing `tests/data` case first.

1. `src/data/levels/level-<id>.json`: copy the shape of `level-01.json` (map, starting units and structures, glint fields, enemy plan, objective, `storyRefs`). `src/data/schema.ts` and the `*Checks.ts` files in `src/data` define and cross-check it.
2. `src/data/story/level-<id>.json`: a briefing, a debrief-win and a debrief-lose entry per faction (`id`, `levelId`, `factionId`, `kind`, `title`, `speaker`, `paragraphs`). List all ids in the level's `storyRefs`.
3. `src/data/content.ts`: import the level and add it to the `levels` array. `story` is one file: spread the new story entries into it.
4. `tests/data/bundledContent.test.ts` pins the level ids and the two faction ids: update it. Add `tests/data` cases for the level, modelled on `level-01.test.ts` and `story-level-01.test.ts`.
5. `make test ARGS="tests/data/<file>.test.ts"`, then `make test-changed`.

`src/main.ts` and `src/worker/simFactory.ts` pass `rawGameContent` to `loadGameData`, so they need no change. Golden scenarios that load the level belong to the `golden-update` skill.
