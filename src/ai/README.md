# src/ai

Pure enemy planners. They take an `AiSnapshot` and `AiMemory` (`types.ts`) and return `AiCommand`s; `enemy.ts` (`planEnemyCommands`) is the entry point.

- Change what the enemy decides (build order, waves, defence, harvesting): here.
- Change how the snapshot is built or how commands reach the world: the `enemyAi*.ts` files in `src/sim`.
- This layer never imports `src/sim`; see `guardrails.cjs`.
