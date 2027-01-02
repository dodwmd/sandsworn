# src/data

Game content as JSON plus the code that loads and checks it. Pure: no other `src` layer and no engine.

- Add or change a unit, structure, faction, level or story text: the JSON here; `schema.ts` holds the shapes and `loader.ts` (`loadGameData`) runs the cross-checks.
- New collection files only load once `content.ts` imports them.
- Single-object files (`rules.json`, `damageMultipliers.json`, `seatColors.json`) have their own module each.
- Recipe and test files: the "Content recipe" section of `CLAUDE.md`.
