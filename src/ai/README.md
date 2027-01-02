# src/ai

Pure enemy planners. `planEnemyCommands(snapshot, config, tick, memory)` in `enemy.ts` returns an `AiPlan` (commands plus the next `AiMemory`); types are in `types.ts`.

- Tune the enemy (build order, waves, surplus, restraint, response, grace): the `enemy` block of `src/data/levels/*.json`. `src/data/enemyPlan.ts` and `enemyConfig.ts` here resolve it into an `EnemyConfig`.
- New enemy behaviour: a planner here.
- Snapshot building, cadence and applying commands: `enemyAi*.ts` in `src/sim/enemy`.
- Import bans: `guardrails.cjs`.
