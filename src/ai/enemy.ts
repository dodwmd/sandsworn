import { planBuildOrder, planPlacements } from "./buildOrder";
import { planHarvesterQueue, planHarvestOrders } from "./harvesting";
import type { AiCommand, AiMemory, AiPlan, AiSnapshot, EnemyConfig } from "./types";
import { planSurplusLaunch, planSurplusStocking } from "./surplus";
import { planWaveLaunch, planWaveStocking } from "./waves";

function firstNonEmpty(...plans: (() => AiCommand[])[]): AiCommand[] {
  for (const plan of plans) {
    const commands = plan();
    if (commands.length > 0) return commands;
  }
  return [];
}

export function planEnemyCommands(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  tick: number,
  memory: AiMemory,
): AiPlan {
  const launch = planWaveLaunch(snapshot, config, tick, memory);
  const spending = firstNonEmpty(
    () => planHarvesterQueue(snapshot, config),
    () => planBuildOrder(snapshot, config),
    () => planWaveStocking(snapshot, config, launch),
    () => planSurplusStocking(snapshot, config, launch),
  );
  return {
    commands: [
      ...planPlacements(snapshot),
      ...planHarvestOrders(snapshot, config),
      ...spending,
      ...launch.commands,
      ...planSurplusLaunch(snapshot, config, tick, launch),
    ],
    memory: launch.state.memory,
  };
}
