import { planEnemyCommands } from "../../../src/ai/enemy";
import type { AiCommand, AiMemory, AiSnapshot, EnemyConfig } from "../../../src/ai/types";
import { built, config, snapshot, unit } from "./aiFixtures";

export const HOME_RADIUS = 10;
export const FALLBACK = 5000;
export const PROBE_TICK = 300;
export const [firstWave, secondWave] = config.waves;

export const restrained: EnemyConfig = {
  ...config,
  structures: [
    ...config.structures,
    { id: "emplacement", cost: 200, requires: ["barracks"], function: "turret", produces: [] },
  ],
  surplus: { bankThreshold: 500, maxSpareUnits: 1, units: ["infantry"] },
  restraint: {
    homeRadius: HOME_RADIUS,
    fallbackTick: FALLBACK,
    probe: { tick: PROBE_TICK, units: ["scout-buggy"] },
    defence: { structure: "emplacement", max: 2 },
  },
};

export const economy = built("power", "refinery", "barracks", "factory");
export const harvester = unit(46, "harvester", "harvesting");
export const waveForce = [unit(41, "infantry"), unit(42, "infantry"), unit(43, "scout-buggy")];
export const NO_PROBE_YET = { launchedWaves: 0 };
const GONE = 999;
export const PROBE_DONE = { launchedWaves: 0, probe: { sent: [GONE], failed: [] } };

export function run(
  tick: number,
  overrides: Partial<AiSnapshot> = {},
  memory?: AiMemory,
): ReturnType<typeof planEnemyCommands> {
  const snap = snapshot({
    structures: economy,
    units: [harvester, ...waveForce],
    ...overrides,
  });
  return planEnemyCommands(snap, restrained, tick, memory ?? PROBE_DONE);
}

export const attacks = (commands: AiCommand[]): AiCommand[] =>
  commands.filter((c) => c.type === "attackMove");
export const buggiesQueued = (commands: AiCommand[]): AiCommand[] =>
  commands.filter((c) => c.type === "queueUnit" && c.unitId === "scout-buggy");
