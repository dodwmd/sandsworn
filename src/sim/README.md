# src/sim

Deterministic simulation: world state, tick, orders, combat, economy, production, fog, storm, wyrms.

- Numbers (costs, speeds, damage, unit and structure stats, level contents) belong in `src/data`; see "Content recipe" in `CLAUDE.md`. Change a sim module only for new behaviour.
- Enemy AI: decisions are planners in `src/ai`. The `enemyAi*.ts` files here connect them to the world: resolve the config, set the think cadence and memory, build the `AiSnapshot`, search placement and slab sites, and submit the commands.
- Import and API bans: `guardrails.cjs`.
