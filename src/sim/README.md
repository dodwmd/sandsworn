# src/sim

Deterministic simulation: world state, tick, orders, pathfinding, combat, economy, production, fog, storm, wyrms.

- Change a rule or a number: the matching module here, or `src/data/rules.json`.
- Enemy AI: the decisions (pure planners) live in `src/ai`. The files `enemyAi*.ts` here only build the `AiSnapshot` from the world, call `planEnemyCommands` and submit the commands. Do not put planning logic here.
- Bans on imports and APIs: `guardrails.cjs`.
