# src/sim

Deterministic simulation: world state, tick, orders, combat, economy, production, fog, storm, wyrms.

- Numbers (costs, speeds, damage, unit and structure stats, level contents) belong in `src/data`; see "Content recipe" in `CLAUDE.md`. Change a sim module only for new behaviour.
- Enemy AI: decisions are planners in `src/ai`. The `enemyAi*.ts` files in `enemy/` connect them to the world: resolve the config, set the think cadence and memory, build the `AiSnapshot`, search placement and slab sites, and submit the commands.
- Import and API bans: `guardrails.cjs`.
- Layout: most files are flat here. Three self-contained families live in subfolders (builder's choice; owner decision pending): `enemy/` (`enemyAi*.ts`), `wyrm/` (`wyrm*.ts`, `vibration.ts`, `vibrationEmitter.ts`, `shelter.ts`), `lift/` (`lift*.ts`, `lifter.ts`). Other families stay flat until they get their own move.
