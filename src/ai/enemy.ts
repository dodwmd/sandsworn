import { planBuildOrder, planPlacements } from "./buildOrder";
import { planHarvesterQueue, planHarvestOrders } from "./harvesting";
import type { AiCommand, AiMemory, AiPlan, AiSnapshot, EnemyConfig } from "./types";
import { planWaveLaunch, planWaveStocking } from "./waves";

function firstNonEmpty(...plans: (() => AiCommand[])[]): AiCommand[] {
  for (const plan of plans) {
    const commands = plan();
    if (commands.length > 0) return commands;
  }
  return [];
}

function remember(memory: AiMemory, launch: AiCommand[]): AiMemory {
  return launch.length === 0 ? memory : { launchedWaves: memory.launchedWaves + 1 };
}

export function planEnemyCommands(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  tick: number,
  memory: AiMemory,
): AiPlan {
  const spending = firstNonEmpty(
    () => planHarvesterQueue(snapshot, config),
    () => planBuildOrder(snapshot, config),
    () => planWaveStocking(snapshot, config, memory),
  );
  const launch = planWaveLaunch(snapshot, config, tick, memory);
  return {
    commands: [
      ...planPlacements(snapshot),
      ...planHarvestOrders(snapshot, config),
      ...spending,
      ...launch,
    ],
    memory: remember(memory, launch),
  };
}
